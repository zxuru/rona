import { describe, expect, test } from 'bun:test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROOT } from './workspaces'

const WORKFLOWS = join(ROOT, '.github/workflows')

interface Paso {
  uses?: string
  name?: string
  run?: string
  with?: Record<string, unknown>
}

interface Trabajo {
  needs?: string | string[]
  'runs-on'?: string
  steps?: Paso[]
  outputs?: Record<string, string>
}

interface Flujo {
  on: Record<string, unknown>
  jobs: Record<string, Trabajo>
}

async function leerFlujos(): Promise<Map<string, Flujo>> {
  const flujos = new Map<string, Flujo>()
  for (const archivo of (await readdir(WORKFLOWS)).filter((nombre) => nombre.endsWith('.yml'))) {
    const texto = await readFile(join(WORKFLOWS, archivo), 'utf8')
    flujos.set(archivo, Bun.YAML.parse(texto) as Flujo)
  }
  return flujos
}

describe('flujos de GitHub', () => {
  test('todos parsean, tienen trabajos y fijan las acciones por SHA', async () => {
    const flujos = await leerFlujos()
    expect([...flujos.keys()]).toContain('ci.yml')
    expect([...flujos.keys()]).toContain('release.yml')
    expect([...flujos.keys()]).toContain('release-please.yml')

    for (const [archivo, flujo] of flujos) {
      expect(Object.keys(flujo.jobs).length, archivo).toBeGreaterThan(0)
      for (const [nombre, trabajo] of Object.entries(flujo.jobs)) {
        for (const paso of trabajo.steps ?? []) {
          if (paso.uses === undefined) continue
          if (paso.uses.startsWith('./')) continue
          expect(paso.uses, `${archivo}:${nombre}`).toMatch(/^[^@]+@[0-9a-f]{40}$/)
        }
      }
    }
  })

  test('CI compila y prueba el cliente nativo de Linux', async () => {
    const flujos = await leerFlujos()
    const ci = flujos.get('ci.yml')
    expect(ci).toBeDefined()
    expect(Object.keys(ci?.on ?? {})).toContain('pull_request')
    expect(Object.keys(ci?.on ?? {})).toContain('push')

    const nativo = ci?.jobs['nativo-linux']
    expect(nativo).toBeDefined()
    const pasos = nativo?.steps ?? []
    const qt = pasos.find((paso) => paso.uses?.includes('install-qt-action'))
    expect(qt).toBeDefined()
    expect(String(qt?.with?.version)).toContain('QT_VERSION')
    expect(String(qt?.with?.modules)).toContain('qtmultimedia')
    expect(pasos.some((paso) => paso.run?.includes('bun run nativo:test'))).toBe(true)
  })

  test('CI compila, prueba y empaqueta el cliente nativo de Windows', async () => {
    const flujos = await leerFlujos()
    const ci = flujos.get('ci.yml')
    const nativo = ci?.jobs['nativo-windows']
    expect(nativo).toBeDefined()
    expect(nativo?.['runs-on']).toBe('windows-2022')
    const pasos = nativo?.steps ?? []
    const qt = pasos.find((paso) => paso.uses?.includes('install-qt-action'))
    expect(String(qt?.with?.host)).toBe('windows')
    expect(String(qt?.with?.arch)).toBe('win64_msvc2022_64')
    expect(String(qt?.with?.modules)).toContain('qtmultimedia')
    expect(pasos.some((paso) => paso.run?.includes('bun run nativo:test:windows'))).toBe(true)
    expect(pasos.some((paso) => paso.run?.includes('bun run nativo:empaquetar:windows'))).toBe(true)
    expect(
      pasos.some((paso) => String(paso.uses ?? '').startsWith('actions/upload-artifact@')),
    ).toBe(true)
  })

  test('release publica el AppImage de Linux y el portable WinUI de Windows, y release-please lo lanza', async () => {
    const flujos = await leerFlujos()
    const release = flujos.get('release.yml')
    expect(release).toBeDefined()
    expect(Object.keys(release?.on ?? {})).toContain('push')
    const dispatch = release?.on.workflow_dispatch as
      | { inputs?: Record<string, { default?: boolean; type?: string }> }
      | undefined
    expect(dispatch?.inputs?.publish?.type).toBe('boolean')
    expect(dispatch?.inputs?.publish?.default).toBe(false)

    expect(Object.keys(release?.jobs ?? {})).toEqual(
      expect.arrayContaining(['comprobar', 'appimage', 'docker', 'publicar']),
    )
    const appimage = release?.jobs.appimage
    expect(appimage?.needs).toBe('comprobar')
    const pasos = appimage?.steps ?? []
    expect(pasos.some((paso) => paso.uses?.includes('install-qt-action'))).toBe(true)
    expect(pasos.some((paso) => paso.run?.includes('bun run nativo:test'))).toBe(true)
    expect(pasos.some((paso) => paso.run?.includes('packaging/linux/empaquetar.sh'))).toBe(true)
    expect(pasos.some((paso) => paso.run?.includes('sha256sum'))).toBe(true)
    expect(
      pasos.some((paso) => String(paso.uses ?? '').startsWith('actions/upload-artifact@')),
    ).toBe(true)

    const winui = release?.jobs['winui-windows']
    expect(winui?.needs).toBe('comprobar')
    expect(String(winui?.['runs-on'])).toMatch(/^windows-/)
    const pasosWinui = winui?.steps ?? []
    expect(pasosWinui.some((paso) => paso.uses?.startsWith('actions/setup-dotnet@'))).toBe(true)
    expect(
      pasosWinui.some((paso) => paso.run?.includes('packaging/windows/empaquetar-winui.ps1')),
    ).toBe(true)
    expect(pasosWinui.some((paso) => paso.uses?.startsWith('actions/upload-artifact@'))).toBe(true)
    const subidaWinui = pasosWinui.find((paso) => paso.uses?.startsWith('actions/upload-artifact@'))
    expect(String(subidaWinui?.with?.path ?? '')).toContain('autoextraible.exe')
    expect(
      pasosWinui.some((paso) => String(paso.run ?? '').includes('RONA_AUTOEXTRAIBLE_DESTINO')),
    ).toBe(true)

    const publicar = release?.jobs.publicar
    expect(publicar?.needs).toEqual(
      expect.arrayContaining(['comprobar', 'appimage', 'winui-windows', 'docker']),
    )
    const descargas = publicar?.steps?.filter((paso) =>
      paso.uses?.startsWith('actions/download-artifact@'),
    )
    expect(descargas?.some((paso) => paso.with?.name === 'winui-windows-x64')).toBe(true)
    expect(
      publicar?.steps?.some((paso) =>
        paso.run?.includes('sha256sum -c SHA256SUMS-winui-windows.txt'),
      ),
    ).toBe(true)
    expect(
      publicar?.steps?.some((paso) => paso.run?.includes('winui-windows-x64-autoextraible\\.exe$')),
    ).toBe(true)

    const rp = flujos.get('release-please.yml')
    const lanzar = rp?.jobs['release-please']?.steps?.find((paso) =>
      paso.run?.includes('gh workflow run release.yml'),
    )
    expect(lanzar).toBeDefined()
    expect(lanzar?.run).toContain('-f publish=true')
  })

  test('el cliente WinUI se actualiza desde GitHub y el empaquetado fija la versión publicada', async () => {
    const actualizaciones = await readFile(
      join(ROOT, 'nativo-win/Services/Actualizaciones.cs'),
      'utf8',
    )
    expect(actualizaciones).toContain('api.github.com/repos/{Repositorio}/releases/latest')
    expect(actualizaciones).toContain('SHA256SUMS-winui-windows.txt')
    expect(actualizaciones).toContain('SHA256.HashDataAsync')
    expect(actualizaciones).toContain('releases/download/')
    expect(actualizaciones).toContain('LimpiarInstalacionesAnteriores')
    expect(actualizaciones).toContain('ReparsePoint')

    const aplicacion = await readFile(join(ROOT, 'nativo-win/App.xaml.cs'), 'utf8')
    expect(aplicacion).toContain('Actualizaciones.LimpiarInstalacionesAnteriores()')

    const empaquetar = await readFile(join(ROOT, 'packaging/windows/empaquetar-winui.ps1'), 'utf8')
    expect(empaquetar).toContain('"-p:Version=$version"')
    expect(empaquetar).toContain('"-p:InformationalVersion=$version"')

    const ajustes = await readFile(join(ROOT, 'nativo-win/Views/SettingsPage.xaml'), 'utf8')
    expect(ajustes).toContain('x:Name="BotonActualizar"')
    expect(ajustes).toContain('x:Name="TarjetaActualizaciones"')
    const lateral = await readFile(join(ROOT, 'nativo-win/MainWindow.xaml'), 'utf8')
    expect(lateral).toContain('x:Name="PuntoActualizacion"')
  })

  test('el autoextraible ofrece acceso directo en el escritorio que sigue funcionando al actualizar', async () => {
    const autoextraible = await readFile(
      join(ROOT, 'packaging/windows/autoextraible/RonaAutoextraible.cs'),
      'utf8',
    )
    expect(autoextraible).toContain('Colocar icono en el escritorio')
    expect(autoextraible).toContain('Icono colocado en el escritorio')
    expect(autoextraible).toContain('Iniciar RoNa.exe')
    expect(autoextraible).toContain('RoNa.lnk')
    expect(autoextraible).toContain('IShellLinkW')
    expect(autoextraible).toContain('"--abrir"')
    expect(autoextraible).toContain('"--icono-escritorio"')
    expect(autoextraible).toContain('RONA_ESCRITORIO_DIR')

    const lanzador = await readFile(
      join(ROOT, 'packaging/windows/autoextraible/RonaIniciar.cs'),
      'utf8',
    )
    expect(lanzador).toContain('ElegirEjecutable')
    expect(lanzador).toContain('Version.TryParse')

    const empaquetar = await readFile(join(ROOT, 'packaging/windows/empaquetar-winui.ps1'), 'utf8')
    expect(empaquetar).toContain('RonaIniciar.cs')
    expect(empaquetar).toContain('IniciarRoNa.exe')
    expect(empaquetar).toContain('/resource:$pngFuente,RonaIcono.png')

    const actualizaciones = await readFile(
      join(ROOT, 'nativo-win/Services/Actualizaciones.cs'),
      'utf8',
    )
    expect(actualizaciones).toContain("-ArgumentList '--abrir'")

    const release = await readFile(join(ROOT, '.github/workflows/release.yml'), 'utf8')
    expect(release).toContain('--icono-escritorio')
    expect(release).toContain('RONA_ESCRITORIO_DIR')
    expect(release).toContain('Iniciar RoNa.exe')
  })
})

describe('tarjetas de RoNa', () => {
  test('todas las parrillas usan el contenedor sin placa y la tarjeta con hover propio', async () => {
    const vistas = (await readdir(join(ROOT, 'nativo-win/Views'))).filter((nombre) =>
      nombre.endsWith('.xaml'),
    )
    let total = 0
    for (const archivo of vistas) {
      const xaml = await readFile(join(ROOT, 'nativo-win/Views', archivo), 'utf8')
      const parrillas = xaml.match(/<GridView\s/g)?.length ?? 0
      if (parrillas === 0) continue
      total += parrillas
      expect(
        xaml.match(/ItemContainerStyle="\{StaticResource RonaTarjetaItem\}"/g)?.length ?? 0,
        archivo,
      ).toBe(parrillas)
      expect(xaml.match(/controls:TarjetaRona\.Vigilar="True"/g)?.length ?? 0, archivo).toBe(
        parrillas,
      )
    }
    expect(total).toBeGreaterThanOrEqual(15)

    const app = await readFile(join(ROOT, 'nativo-win/App.xaml'), 'utf8')
    expect(app).toContain('TargetType="controls:TarjetaRona"')
    expect(app).toContain('x:Key="RonaTarjetaItem"')
    expect(app).toContain('RonaBordeHoverBrush')
    expect(app).toContain(
      '<Setter Target="Fondo.Background" Value="{StaticResource RonaElevadaBrush}" />',
    )
    expect(app).toContain(
      '<Setter Target="Fondo.Background" Value="{StaticResource RonaSuperficiePulsadaBrush}" />',
    )
    expect(app).toContain('PointerOverBackground="Transparent"')
    expect(app).toContain('PressedBackground="Transparent"')
    expect(app).toContain('x:Name="HaloPlay"')

    const control = await readFile(join(ROOT, 'nativo-win/Controls/TarjetaRona.cs'), 'utf8')
    expect(control).toContain('VisualStateManager.GoToState(this, estado, usarTransicion)')
    expect(control).toContain('"Pulsado"')
    expect(control).toContain('MostrarPlay')
    expect(control).toContain('Grid_GotFocus')
  })

  test('«Continuar viendo» dibuja el play de la tarjeta y su tiempo restante tiene contraste suficiente', async () => {
    const inicio = await readFile(join(ROOT, 'nativo-win/Views/HomePage.xaml'), 'utf8')
    const continuar = inicio.slice(
      inicio.indexOf('x:Name="ContinuarGrid"'),
      inicio.indexOf('<!-- Quiero ver -->'),
    )
    expect(continuar).toContain('controls:TarjetaRona')
    expect(continuar).toContain('MostrarPlay="True"')
    expect(continuar).not.toContain('RonaTextoMutedBrush')
    expect(continuar).toMatch(
      /Text="\{Binding RestanteTexto\}"[\s\S]*?Foreground="\{StaticResource RonaTextoDimBrush\}"/,
    )
  })
})

describe('reproductor: saltos y siguiente episodio', () => {
  test('el reproductor ofrece saltar opening, ending o resumen con tecla S y cuenta atrás de 8 s', async () => {
    const playerXaml = await readFile(join(ROOT, 'nativo-win/Views/PlayerPage.xaml'), 'utf8')
    expect(playerXaml).toContain('x:Name="BotonSaltar"')
    expect(playerXaml).toContain('AutomationProperties.Name="Saltar opening"')
    expect(playerXaml).toContain('tecla S')
    expect(playerXaml).toContain('x:Name="TarjetaFin"')
    expect(playerXaml).toContain('x:Name="BotonReproducirAhora"')
    expect(playerXaml).toContain('Content="Reproducir ahora"')
    expect(playerXaml).toContain('x:Name="BotonCancelarCuenta"')
    expect(playerXaml).toContain('Content="Cancelar"')
    expect(playerXaml).toContain('x:Name="BotonAuto"')
    expect(playerXaml).toContain('Canvas.ZIndex="30"')

    const player = await readFile(join(ROOT, 'nativo-win/Views/PlayerPage.xaml.cs'), 'utf8')
    expect(player).toContain('SegundosDelSiguiente = 8')
    expect(player).toContain('VirtualKey.S')
    expect(player).toContain('GetEnrichmentAsync(')
    expect(player).toContain('GetSkipTimesAsync(')
    expect(player).toContain('SaltosReproductor.IntervaloActivo(')
    expect(player).toContain('SaltosReproductor.DestinoDeSalto(')
    expect(player).toContain('SiguienteEpisodio.DespuesDe(')
    expect(player).toContain('SiguienteEpisodio.NombreVisible(')
    expect(player).toContain('_saltarAuto && !_saltados.Contains(clave)')
    expect(player).toContain('AvanzarAlSiguienteAsync')
    expect(player).toContain('GuardarProgresoFinalAsync')
    expect(player).toContain('PreferenciasReproductor.Leer()')
    expect(player).toContain('PreferenciasReproductor.Guardar(')
  })

  test('la API pide los saltos con duración y los ajustes guardan las preferencias del reproductor', async () => {
    const api = await readFile(join(ROOT, 'nativo-win/Services/RonaApi.cs'), 'utf8')
    expect(api).toContain('GetSkipTimesAsync')
    expect(api).toContain('/api/skip-times/{anilistId}/{episodio}?length={largo}')
    expect(api).toContain('largo > 86400')

    const logica = await readFile(join(ROOT, 'nativo-win/Services/ReproductorLogica.cs'), 'utf8')
    expect(logica).toContain('IntervaloActivo')
    expect(logica).toContain('DestinoDeSalto')
    expect(logica).toContain('"Saltar opening"')
    expect(logica).toContain('"Saltar ending"')
    expect(logica).toContain('"Saltar resumen"')
    expect(logica).toContain('MargenMaximoS = 5')
    expect(logica).toContain('DespuesDe')

    const prefs = await readFile(
      join(ROOT, 'nativo-win/Services/PreferenciasReproductor.cs'),
      'utf8',
    )
    expect(prefs).toContain('public bool AutoReproduccion { get; set; } = true')
    expect(prefs).toContain('public bool SaltarAutomatico { get; set; }')
    expect(prefs).toContain('public bool ConsultarAniSkip { get; set; } = true')
    expect(prefs).toContain('RONA_PREFERENCIAS_REPRODUCTOR')
    expect(prefs).toContain('RoNa')
    expect(prefs).toContain('reproductor.json')

    const settingsXaml = await readFile(join(ROOT, 'nativo-win/Views/SettingsPage.xaml'), 'utf8')
    expect(settingsXaml).toContain('Text="Reproductor"')
    expect(settingsXaml).toContain('x:Name="AutoReproductorSwitch"')
    expect(settingsXaml).toContain('x:Name="SaltarAutoSwitch"')
    expect(settingsXaml).toContain('x:Name="MargenSaltoCombo"')
    expect(settingsXaml).toContain('x:Name="ConsultarAniSkipSwitch"')
    const settings = await readFile(join(ROOT, 'nativo-win/Views/SettingsPage.xaml.cs'), 'utf8')
    expect(settings).toContain('PreferenciasReproductor.Guardar(')
    expect(settings).toContain('CargarPreferenciasReproductor')
  })
})
