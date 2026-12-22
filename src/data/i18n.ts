import { Language, SectionId } from '../types/evo';

export interface Dictionary {
  nav: Record<SectionId, string>;
  motto: string;
  demoNoticeShort: string;
  sidebar: {
    collapse: string;
    expand: string;
    quickMenu: string;
    mainGroup: string;
    systemGroup: string;
    groups: {
      home: string;
      play: string;
      manage: string;
      system: string;
    };
  };
  topbar: {
    notifications: string;
    noNotifications: string;
    markAllRead: string;
    fullscreenEnter: string;
    fullscreenExit: string;
    profile: string;
    quickMenu: string;
  };
  quickMenu: {
    title: string;
    subtitle: string;
    goHome: string;
    currentGame: string;
    noActiveGame: string;
    connectionState: string;
    performanceProfile: string;
    profileNoteDemo: string;
    profileNoteLinux: string;
    quickSettings: string;
    fullscreen: string;
    sounds: string;
    language: string;
    scale: string;
    close: string;
    openSettings: string;
    hotkeyLabel: string;
  };
  home: {
    resume: string;
    exploreLibrary: string;
    continuePlaying: string;
    recentGames: string;
    favoriteGames: string;
    quickConsoles: string;
    recentEmulators: string;
    recentActivity: string;
    systemStatus: string;
    noFavorites: string;
    addFavoritesHint: string;
    noActivity: string;
    viewAll: string;
    profileLabel: string;
    controllerLabel: string;
    environmentLabel: string;
    environmentValue: string;
    emulatorsLabel: string;
    emulatorsValue: string;
    hoursPlayed: string;
    lastPlayed: string;
    featuredLabel: string;
    openLibrary: string;
    openQuickMenu: string;
    quickAccess: string;
    pcGamesAccessDesc: string;
    libraryAccessDesc: string;
    consolesAccessDesc: string;
    typographicSleeveLabel: string;
  };
  verification: {
    REAL: string;
    DEMO: string;
    UNVERIFIED: string;
    filterAll: string;
    noneRealNotice: string;
    noOfficialCoverNote: string;
  };
  library: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    tabAll: string;
    tabFavorites: string;
    tabRecent: string;
    allPlatforms: string;
    sortRecent: string;
    sortAlpha: string;
    sortYear: string;
    sortTime: string;
    emptyTitle: string;
    emptyDesc: string;
    resetFilters: string;
    demoBanner: string;
  };
  consoles: {
    title: string;
    subtitle: string;
    disclaimer: string;
    filterAll: string;
    viewGames: string;
    openEmulator: string;
    noEmulator: string;
    titlesInDemo: string;
    readinessLabels: Record<string, string>;
  };
  emulators: {
    title: string;
    subtitle: string;
    disclaimer: string;
    installState: string;
    statusPlanned: string;
    statusNotInstalled: string;
    statusExperimental: string;
    configure: string;
    saveConfig: string;
    resetConfig: string;
    savedFeedback: string;
    backend: string;
    resolution: string;
    shader: string;
    frameLimit: string;
    audioLatency: string;
    savesPath: string;
    controllerPreset: string;
    vsync: string;
    integerScaling: string;
    platforms: string;
    integration: string;
    noteNotInstalled: string;
  };
  pcGames: {
    title: string;
    subtitle: string;
    honestyBanner: string;
    sourcesTitle: string;
    libraryTitle: string;
    emptyTitle: string;
    emptyDesc: string;
    configurePaths: string;
    checkConnection: string;
    pendingIntegration: string;
    supportedSources: string;
    launchNote: string;
  };
  captures: {
    title: string;
    subtitle: string;
    honestyBanner: string;
    tabCaptures: string;
    tabSaves: string;
    emptyCapturesTitle: string;
    emptyCapturesDesc: string;
    savesHeader: string;
    savesPathLabel: string;
    slotLabel: string;
    emptySlot: string;
    lastRecord: string;
    openGame: string;
    configureSaves: string;
    pendingDaemon: string;
  };
  performance: {
    title: string;
    subtitle: string;
    honestyBanner: string;
    detectedSection: string;
    unavailableSection: string;
    profilesSection: string;
    cpuCores: string;
    ramApprox: string;
    gpuWebgl: string;
    displayInfo: string;
    notAvailableWeb: string;
    cpuTemp: string;
    gpuTemp: string;
    cpuUsage: string;
    gpuUsage: string;
    powerTdp: string;
    fanSpeed: string;
    requiresDaemon: string;
    profileSilent: string;
    profileSilentDesc: string;
    profileBalanced: string;
    profileBalancedDesc: string;
    profilePerf: string;
    profilePerfDesc: string;
    profileCustom: string;
    profileCustomDesc: string;
    targetTdp: string;
    fpsCap: string;
    cpuGovernor: string;
    fanCurve: string;
    architectureTitle: string;
    refreshProbe: string;
  };
  settings: {
    title: string;
    subtitle: string;
    categories: {
      language: string;
      display: string;
      sound: string;
      controllers: string;
      library: string;
      system: string;
      updates: string;
    };
    resetAll: string;
    resetConfirm: string;
    savedNotice: string;
  };
  modal: {
    demoTag: string;
    launchDemo: string;
    launchingMessage: string;
    favoriteAdd: string;
    favoriteRemove: string;
    plannedCommand: string;
    saveSlotsTitle: string;
    emptySlot: string;
    close: string;
    platform: string;
    year: string;
    genre: string;
    playTime: string;
    size: string;
    region: string;
    simulatedDone: string;
  };
  controls: {
    navigate: string;
    select: string;
    back: string;
    switchTab: string;
    favorite: string;
    quickMenu: string;
    keyboard: string;
    gamepadConnected: string;
    noGamepad: string;
  };
  controllerLab: {
    title: string;
    subtitle: string;
    connected: string;
    disconnected: string;
    noController: string;
    buttons: string;
    axes: string;
    vibration: string;
    vibrationAvailable: string;
    vibrationUnavailable: string;
    testVibration: string;
    browserNote: string;
  };
}

export const I18N: Record<Language, Dictionary> = {
  es: {
    nav: {
      home: 'HOME',
      library: 'MI BIBLIOTECA',
      consoles: 'CONSOLAS',
      emulators: 'EMULADORES',
      'controller-lab': 'CONTROLLER LAB',
      'pc-games': 'JUEGOS DE PC',
      performance: 'RENDIMIENTO',
      captures: 'CAPTURAS Y PARTIDAS',
      settings: 'CONFIGURACIÓN',
    },
    motto: 'YOUR GAMES. YOUR HARDWARE. YOUR CONTROL.',
    demoNoticeShort: 'Entorno de demostración · Sin emulación local conectada',
    sidebar: {
      collapse: 'Contraer menú',
      expand: 'Expandir menú',
      quickMenu: 'Menú rápido',
      mainGroup: 'Catálogo',
      systemGroup: 'Sistema',
      groups: {
        home: 'INICIO',
        play: 'JUGAR',
        manage: 'GESTIONAR',
        system: 'SISTEMA',
      },
    },
    topbar: {
      notifications: 'Notificaciones',
      noNotifications: 'Sin avisos pendientes.',
      markAllRead: 'Marcar leídas',
      fullscreenEnter: 'Pantalla completa',
      fullscreenExit: 'Salir de pantalla completa',
      profile: 'Perfil',
      quickMenu: 'Menú rápido',
    },
    quickMenu: {
      title: 'MENÚ RÁPIDO EVO',
      subtitle: 'Acceso inmediato del sistema sin perder tu contexto.',
      goHome: 'Volver a HOME',
      currentGame: 'Juego seleccionado',
      noActiveGame: 'Ningún juego abierto en esta sesión',
      connectionState: 'Estado de conexión',
      performanceProfile: 'Perfil de rendimiento',
      profileNoteDemo: 'En modo DEMO solo se guarda tu preferencia local; no modifica hardware real.',
      profileNoteLinux: 'Se envía al daemon Linux únicamente si la conexión está activa.',
      quickSettings: 'Ajustes rápidos',
      fullscreen: 'Pantalla completa',
      sounds: 'Sonidos de interfaz',
      language: 'Idioma',
      scale: 'Escala TV',
      close: 'Cerrar y volver',
      openSettings: 'Abrir configuración',
      hotkeyLabel: 'Tecla',
    },
    home: {
      resume: 'Abrir ficha',
      exploreLibrary: 'Explorar biblioteca',
      continuePlaying: 'Continuar jugando',
      recentGames: 'Juegos recientes',
      favoriteGames: 'Favoritos',
      quickConsoles: 'Acceso rápido a consolas',
      recentEmulators: 'Últimos emuladores utilizados',
      recentActivity: 'Actividad reciente',
      systemStatus: 'Estado del sistema',
      noFavorites: 'Aún no hay juegos marcados como favoritos.',
      addFavoritesHint: 'Abre cualquier título o pulsa X para fijarlo aquí.',
      noActivity: 'Aún no hay actividad registrada en esta sesión.',
      viewAll: 'Ver todo',
      profileLabel: 'Perfil activo',
      controllerLabel: 'Entrada detectada',
      environmentLabel: 'Conexión',
      environmentValue: 'Demo web · API Linux pendiente',
      emulatorsLabel: 'Emuladores',
      emulatorsValue: '0 instalados (registro listo)',
      hoursPlayed: 'jugadas',
      lastPlayed: 'Última vez',
      featuredLabel: 'Destacado principal',
      openLibrary: 'Biblioteca completa',
      openQuickMenu: 'Menú rápido',
      quickAccess: 'Accesos rápidos',
      pcGamesAccessDesc: 'Nativos Linux, Proton y lanzadores',
      libraryAccessDesc: 'Explorar, filtrar y ordenar catálogo',
      consolesAccessDesc: 'Explorar fabricantes y generaciones',
      typographicSleeveLabel: 'Portada tipográfica · Sin arte oficial verificado',
    },
    verification: {
      REAL: 'REAL',
      DEMO: 'DEMO',
      UNVERIFIED: 'NO VERIFICADO',
      filterAll: 'Todas las clases',
      noneRealNotice: '0 juegos comerciales reales escaneados · Las 12 entradas mostradas son títulos ficticios de demostración.',
      noOfficialCoverNote: 'Sin carátula oficial verificada',
    },
    library: {
      title: 'Mi biblioteca',
      subtitle: 'Catálogo general multiplataforma con búsqueda, filtros y favoritos persistentes.',
      searchPlaceholder: 'Buscar por título, género o consola…',
      tabAll: 'Todos',
      tabFavorites: 'Favoritos',
      tabRecent: 'Recientes',
      allPlatforms: 'Todas las plataformas',
      sortRecent: 'Más recientes',
      sortAlpha: 'Alfabético',
      sortYear: 'Año',
      sortTime: 'Tiempo jugado',
      emptyTitle: 'Sin coincidencias',
      emptyDesc: 'No hay títulos que coincidan con el filtro actual.',
      resetFilters: 'Restablecer filtros',
      demoBanner: 'Entradas demo con portada tipográfica · Ninguna ROM, BIOS ni carátula ficticia presentada como oficial.',
    },
    consoles: {
      title: 'Consolas',
      subtitle: 'Taxonomía completa de plataformas previstas para EVO CONSOLE OS.',
      disclaimer:
        'La presencia de una categoría no significa que su emulación esté implementada ni que el emulador esté instalado.',
      filterAll: 'Todas',
      viewGames: 'Ver títulos demo',
      openEmulator: 'Configurar emulador',
      noEmulator: 'Sin emulador asignado',
      titlesInDemo: 'títulos demo',
      readinessLabels: {
        planned_retroarch: 'Previsto · RetroArch',
        planned_standalone: 'Previsto · Independiente',
        experimental_future: 'Experimental futuro',
        native_or_stream_future: 'Streaming / Nativo futuro',
      },
    },
    emulators: {
      title: 'Emuladores',
      subtitle: 'Registro y configuración individual preparada para integración en Fedora Atomic / Bazzite.',
      disclaimer:
        'Ningún binario de emulación está instalado ni conectado en este entorno web. Los ajustes se guardan localmente como plantilla futura.',
      installState: 'Estado',
      statusPlanned: 'No instalado · Previsto Flatpak',
      statusNotInstalled: 'No instalado · Demo',
      statusExperimental: 'No instalado · Experimental',
      configure: 'Configurar',
      saveConfig: 'Guardar plantilla',
      resetConfig: 'Restaurar valores',
      savedFeedback: 'Configuración guardada en almacenamiento local.',
      backend: 'Backend de vídeo',
      resolution: 'Resolución interna',
      shader: 'Filtro / Shader',
      frameLimit: 'Límite de FPS',
      audioLatency: 'Latencia de audio (ms)',
      savesPath: 'Ruta de partidas guardadas',
      controllerPreset: 'Perfil de mando',
      vsync: 'Sincronización vertical (VSync)',
      integerScaling: 'Escalado entero',
      platforms: 'Plataformas',
      integration: 'Integración prevista',
      noteNotInstalled: 'Este perfil se aplicará cuando el servicio local de EVO en Linux detecte el binario instalado.',
    },
    pcGames: {
      title: 'Juegos de PC',
      subtitle: 'Sección preparada para títulos nativos de Linux, Proton y lanzadores compatibles.',
      honestyBanner:
        'No hay títulos de PC detectados ni integrados todavía. En modo DEMO no se inventan instalaciones de Steam, Lutris o Heroic; el escaneo local requiere el servicio Linux de EVO.',
      sourcesTitle: 'Orígenes previstos en Linux',
      libraryTitle: 'Biblioteca PC detectada',
      emptyTitle: 'Sin juegos de PC indexados',
      emptyDesc:
        'Conecta el servicio local de EVO en Fedora Atomic / Bazzite o define tu carpeta raíz para detectar ejecutables y accesos directos cuando el daemon esté disponible.',
      configurePaths: 'Configurar rutas',
      checkConnection: 'Revisar conexión Linux',
      pendingIntegration: 'Integración pendiente',
      supportedSources: 'Capas compatibles planificadas',
      launchNote: 'Sin ejecución nativa en navegador.',
    },
    captures: {
      title: 'Capturas y partidas',
      subtitle: 'Galería multimedia y registro de partidas guardadas con estado real del entorno.',
      honestyBanner:
        'Las capturas de pantalla y el respaldo físico de partidas requieren acceso al sistema de archivos mediante el daemon Linux de EVO. No se muestran imágenes falsas ni archivos inexistentes.',
      tabCaptures: 'Capturas',
      tabSaves: 'Partidas guardadas',
      emptyCapturesTitle: 'Aún no hay capturas locales',
      emptyCapturesDesc:
        'Cuando el servicio Linux de EVO esté activo, las capturas tomadas durante el juego aparecerán aquí organizadas por título y fecha.',
      savesHeader: 'Estado de ranuras por título',
      savesPathLabel: 'Directorio configurado',
      slotLabel: 'Ranura',
      emptySlot: 'Sin archivo verificado',
      lastRecord: 'Último registro local',
      openGame: 'Abrir ficha',
      configureSaves: 'Configurar ruta de partidas',
      pendingDaemon: 'Requiere daemon Linux',
    },
    performance: {
      title: 'Rendimiento',
      subtitle: 'Lectura honesta de hardware y perfiles energéticos de consola.',
      honestyBanner:
        'No se inventan datos de hardware reales. En este navegador solo se muestran las propiedades que el propio sistema expone; temperaturas, carga real y TDP requieren el futuro daemon Linux (sysfs / lm-sensors / DRM).',
      detectedSection: 'Información detectada por el navegador',
      unavailableSection: 'Sensores de sistema (no disponibles en web)',
      profilesSection: 'Perfiles de rendimiento',
      cpuCores: 'Hilos lógicos de CPU',
      ramApprox: 'Memoria RAM aproximada',
      gpuWebgl: 'Adaptador gráfico (WebGL)',
      displayInfo: 'Pantalla y escala',
      notAvailableWeb: 'No disponible sin servicio Linux',
      cpuTemp: 'Temperatura CPU',
      gpuTemp: 'Temperatura GPU',
      cpuUsage: 'Uso CPU en tiempo real',
      gpuUsage: 'Uso GPU / VRAM',
      powerTdp: 'Consumo / TDP real',
      fanSpeed: 'Velocidad del ventilador',
      requiresDaemon: 'Pendiente · evo-hwmond',
      profileSilent: 'Silencioso',
      profileSilentDesc: 'Prioriza bajo ruido térmico y eficiencia energética para 8/16-bit.',
      profileBalanced: 'Equilibrado',
      profileBalancedDesc: 'Ajuste dinámico para emulación estándar de 5.ª a 7.ª generación.',
      profilePerf: 'Rendimiento',
      profilePerfDesc: 'Prioriza relojes sostenidos y baja latencia para títulos exigentes.',
      profileCustom: 'Personalizado',
      profileCustomDesc: 'Define manualmente los objetivos para el futuro controlador Linux.',
      targetTdp: 'Objetivo TDP (W)',
      fpsCap: 'Límite global de FPS',
      cpuGovernor: 'Gobernador CPU',
      fanCurve: 'Curva de ventilador',
      architectureTitle: 'Integración futura con servicios Linux',
      refreshProbe: 'Actualizar lectura',
    },
    settings: {
      title: 'Configuración',
      subtitle: 'Preferencias locales de EVO Launcher 0.1.0.',
      categories: {
        language: 'Idioma',
        display: 'Pantalla',
        sound: 'Sonido',
        controllers: 'Mandos',
        library: 'Biblioteca',
        system: 'Sistema',
        updates: 'Actualizaciones',
      },
      resetAll: 'Restablecer datos locales',
      resetConfirm: 'Pulsa de nuevo para confirmar',
      savedNotice: 'Preferencia guardada localmente.',
    },
    modal: {
      demoTag: 'Título de demostración',
      launchDemo: 'Simular lanzamiento',
      launchingMessage: 'Entorno web: en Linux (Fedora Atomic / Bazzite) EVO ejecutaría el comando inferior a través del servicio local.',
      favoriteAdd: 'Añadir a favoritos',
      favoriteRemove: 'Quitar de favoritos',
      plannedCommand: 'Comando previsto en Linux',
      saveSlotsTitle: 'Ranuras de guardado (esquema demo)',
      emptySlot: 'Ranura vacía',
      close: 'Cerrar',
      platform: 'Plataforma',
      year: 'Año',
      genre: 'Género',
      playTime: 'Tiempo demo',
      size: 'Tamaño est.',
      region: 'Región',
      simulatedDone: 'Registro de "última partida" actualizado localmente.',
    },
    controls: {
      navigate: 'Navegar',
      select: 'Aceptar',
      back: 'Volver',
      switchTab: 'Sección',
      favorite: 'Favorito',
      quickMenu: 'Menú rápido',
      keyboard: 'Teclado y ratón',
      gamepadConnected: 'Mando detectado',
      noGamepad: 'Sin mando conectado',
    },
    controllerLab: {
      title: 'Controller Lab',
      subtitle: 'Prueba en tiempo real los mandos que el sistema expone a Gamepad API.',
      connected: 'MANDO CONECTADO',
      disconnected: 'MANDO DESCONECTADO',
      noController: 'Conecta un mando por USB o Bluetooth y pulsa cualquier botón.',
      buttons: 'Botones',
      axes: 'Ejes analógicos',
      vibration: 'Vibración',
      vibrationAvailable: 'Soportada por este mando',
      vibrationUnavailable: 'No expuesta por el navegador o mando',
      testVibration: 'Probar vibración',
      browserNote: 'Gamepad API no informa de forma fiable si la conexión es USB o Bluetooth.',
    },
  },
  en: {
    nav: {
      home: 'HOME',
      library: 'MY LIBRARY',
      consoles: 'CONSOLES',
      emulators: 'EMULATORS',
      'controller-lab': 'CONTROLLER LAB',
      'pc-games': 'PC GAMES',
      performance: 'PERFORMANCE',
      captures: 'CAPTURES & SAVES',
      settings: 'SETTINGS',
    },
    motto: 'YOUR GAMES. YOUR HARDWARE. YOUR CONTROL.',
    demoNoticeShort: 'Demo environment · No local emulation daemon connected',
    sidebar: {
      collapse: 'Collapse menu',
      expand: 'Expand menu',
      quickMenu: 'Quick menu',
      mainGroup: 'Catalog',
      systemGroup: 'System',
      groups: {
        home: 'HOME',
        play: 'PLAY',
        manage: 'MANAGE',
        system: 'SYSTEM',
      },
    },
    topbar: {
      notifications: 'Notifications',
      noNotifications: 'No pending notices.',
      markAllRead: 'Mark all read',
      fullscreenEnter: 'Fullscreen',
      fullscreenExit: 'Exit fullscreen',
      profile: 'Profile',
      quickMenu: 'Quick menu',
    },
    quickMenu: {
      title: 'EVO QUICK MENU',
      subtitle: 'Instant system access without losing your place.',
      goHome: 'Return to HOME',
      currentGame: 'Selected game',
      noActiveGame: 'No game open in this session',
      connectionState: 'Connection state',
      performanceProfile: 'Performance profile',
      profileNoteDemo: 'In DEMO mode this only saves your local preference; no real hardware is modified.',
      profileNoteLinux: 'Sent to the Linux daemon only when actively connected.',
      quickSettings: 'Quick settings',
      fullscreen: 'Fullscreen',
      sounds: 'UI sounds',
      language: 'Language',
      scale: 'TV scale',
      close: 'Close and return',
      openSettings: 'Open settings',
      hotkeyLabel: 'Key',
    },
    home: {
      resume: 'Open details',
      exploreLibrary: 'Explore library',
      continuePlaying: 'Continue playing',
      recentGames: 'Recent games',
      favoriteGames: 'Favorites',
      quickConsoles: 'Quick console access',
      recentEmulators: 'Recently used emulators',
      recentActivity: 'Recent activity',
      systemStatus: 'System status',
      noFavorites: 'No favorite games pinned yet.',
      addFavoritesHint: 'Open any title or press X to pin it here.',
      noActivity: 'No activity recorded in this session yet.',
      viewAll: 'View all',
      profileLabel: 'Active profile',
      controllerLabel: 'Detected input',
      environmentLabel: 'Connection',
      environmentValue: 'Web demo · Linux API pending',
      emulatorsLabel: 'Emulators',
      emulatorsValue: '0 installed (registry ready)',
      hoursPlayed: 'played',
      lastPlayed: 'Last played',
      featuredLabel: 'Featured spotlight',
      openLibrary: 'Full library',
      openQuickMenu: 'Quick menu',
      quickAccess: 'Quick access',
      pcGamesAccessDesc: 'Linux native, Proton, and launchers',
      libraryAccessDesc: 'Browse, filter, and sort catalog',
      consolesAccessDesc: 'Explore makers and generations',
      typographicSleeveLabel: 'Typographic sleeve · No verified official artwork',
    },
    verification: {
      REAL: 'REAL',
      DEMO: 'DEMO',
      UNVERIFIED: 'UNVERIFIED',
      filterAll: 'All classifications',
      noneRealNotice: '0 real commercial games scanned · All 12 entries shown are fictional demo titles.',
      noOfficialCoverNote: 'No verified official cover',
    },
    library: {
      title: 'My library',
      subtitle: 'Multi-platform game catalog with live search, filters, and persistent favorites.',
      searchPlaceholder: 'Search by title, genre, or console…',
      tabAll: 'All',
      tabFavorites: 'Favorites',
      tabRecent: 'Recent',
      allPlatforms: 'All platforms',
      sortRecent: 'Most recent',
      sortAlpha: 'Alphabetical',
      sortYear: 'Year',
      sortTime: 'Play time',
      emptyTitle: 'No matches found',
      emptyDesc: 'No titles match the current filter criteria.',
      resetFilters: 'Reset filters',
      demoBanner: 'Demo entries using typographic sleeves · No ROMs, BIOS files, or fake official box art.',
    },
    consoles: {
      title: 'Consoles',
      subtitle: 'Full platform taxonomy planned for EVO CONSOLE OS.',
      disclaimer:
        'Listing a console category does not imply its emulation is implemented or installed.',
      filterAll: 'All',
      viewGames: 'View demo titles',
      openEmulator: 'Configure emulator',
      noEmulator: 'No emulator assigned',
      titlesInDemo: 'demo titles',
      readinessLabels: {
        planned_retroarch: 'Planned · RetroArch',
        planned_standalone: 'Planned · Standalone',
        experimental_future: 'Future experimental',
        native_or_stream_future: 'Future native / streaming',
      },
    },
    emulators: {
      title: 'Emulators',
      subtitle: 'Registry and per-emulator profiles ready for Fedora Atomic / Bazzite integration.',
      disclaimer:
        'No emulator binaries are installed or wired in this web build. Settings save locally as future launch templates.',
      installState: 'Status',
      statusPlanned: 'Not installed · Planned Flatpak',
      statusNotInstalled: 'Not installed · Demo',
      statusExperimental: 'Not installed · Experimental',
      configure: 'Configure',
      saveConfig: 'Save template',
      resetConfig: 'Reset defaults',
      savedFeedback: 'Template saved to local storage.',
      backend: 'Video backend',
      resolution: 'Internal resolution',
      shader: 'Shader / Filter',
      frameLimit: 'Frame limit (FPS)',
      audioLatency: 'Audio latency (ms)',
      savesPath: 'Save data path',
      controllerPreset: 'Controller preset',
      vsync: 'Vertical sync (VSync)',
      integerScaling: 'Integer scaling',
      platforms: 'Platforms',
      integration: 'Planned integration',
      noteNotInstalled: 'This profile will apply once the local EVO Linux service detects the installed binary.',
    },
    pcGames: {
      title: 'PC Games',
      subtitle: 'Dedicated section prepared for native Linux titles, Proton, and supported launchers.',
      honestyBanner:
        'No PC games are detected or connected yet. DEMO mode never fabricates Steam, Lutris, or Heroic installations; local scanning requires the EVO Linux daemon.',
      sourcesTitle: 'Planned Linux sources',
      libraryTitle: 'Detected PC library',
      emptyTitle: 'No PC games indexed',
      emptyDesc:
        'Connect the EVO local service on Fedora Atomic / Bazzite or configure your root directory to scan executables and shortcuts once the daemon is ready.',
      configurePaths: 'Configure paths',
      checkConnection: 'Check Linux connection',
      pendingIntegration: 'Integration pending',
      supportedSources: 'Planned compatible layers',
      launchNote: 'No native execution in browser.',
    },
    captures: {
      title: 'Captures & saves',
      subtitle: 'Media gallery and game save registry reflecting real runtime status.',
      honestyBanner:
        'Screenshots and physical save backups require filesystem access through the EVO Linux daemon. No placeholder screenshots or fake files are displayed.',
      tabCaptures: 'Captures',
      tabSaves: 'Save data',
      emptyCapturesTitle: 'No local captures yet',
      emptyCapturesDesc:
        'Once the EVO Linux service is active, screenshots captured in-game will appear here organized by title and date.',
      savesHeader: 'Save slot status by title',
      savesPathLabel: 'Configured directory',
      slotLabel: 'Slot',
      emptySlot: 'No verified file',
      lastRecord: 'Last local record',
      openGame: 'Open details',
      configureSaves: 'Configure save path',
      pendingDaemon: 'Requires Linux daemon',
    },
    performance: {
      title: 'Performance',
      subtitle: 'Honest hardware readouts and console power profiles.',
      honestyBanner:
        'No real hardware telemetry is fabricated. Only properties exposed by your browser are shown; temperatures, live load, and TDP require the future Linux daemon (sysfs / lm-sensors / DRM).',
      detectedSection: 'Browser-detected hardware properties',
      unavailableSection: 'System sensors (unavailable on web)',
      profilesSection: 'Performance profiles',
      cpuCores: 'Logical CPU threads',
      ramApprox: 'Approximate RAM',
      gpuWebgl: 'Graphics adapter (WebGL)',
      displayInfo: 'Display & pixel scale',
      notAvailableWeb: 'Unavailable without Linux service',
      cpuTemp: 'CPU temperature',
      gpuTemp: 'GPU temperature',
      cpuUsage: 'Live CPU usage',
      gpuUsage: 'GPU / VRAM usage',
      powerTdp: 'Power / live TDP',
      fanSpeed: 'Fan speed',
      requiresDaemon: 'Pending · evo-hwmond',
      profileSilent: 'Silent',
      profileSilentDesc: 'Prioritizes low fan noise and efficiency for 8/16-bit classics.',
      profileBalanced: 'Balanced',
      profileBalancedDesc: 'Dynamic tuning for standard 5th to 7th gen emulation.',
      profilePerf: 'Performance',
      profilePerfDesc: 'Prioritizes sustained clocks and low latency for heavy titles.',
      profileCustom: 'Custom',
      profileCustomDesc: 'Manually set targets for the future Linux power daemon.',
      targetTdp: 'Target TDP (W)',
      fpsCap: 'Global FPS cap',
      cpuGovernor: 'CPU governor',
      fanCurve: 'Fan curve',
      architectureTitle: 'Future Linux service integration',
      refreshProbe: 'Refresh readout',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Local preferences for EVO Launcher 0.1.0.',
      categories: {
        language: 'Language',
        display: 'Display',
        sound: 'Sound',
        controllers: 'Controllers',
        library: 'Library',
        system: 'System',
        updates: 'Updates',
      },
      resetAll: 'Reset local data',
      resetConfirm: 'Press again to confirm',
      savedNotice: 'Preference saved locally.',
    },
    modal: {
      demoTag: 'Demo title',
      launchDemo: 'Simulate launch',
      launchingMessage: 'Web environment: on Linux (Fedora Atomic / Bazzite), EVO would execute the command below via the local daemon.',
      favoriteAdd: 'Add to favorites',
      favoriteRemove: 'Remove from favorites',
      plannedCommand: 'Planned Linux command',
      saveSlotsTitle: 'Save slots (demo layout)',
      emptySlot: 'Empty slot',
      close: 'Close',
      platform: 'Platform',
      year: 'Year',
      genre: 'Genre',
      playTime: 'Demo time',
      size: 'Est. size',
      region: 'Region',
      simulatedDone: 'Last-played timestamp updated in local storage.',
    },
    controls: {
      navigate: 'Navigate',
      select: 'Confirm',
      back: 'Back',
      switchTab: 'Section',
      favorite: 'Favorite',
      quickMenu: 'Quick menu',
      keyboard: 'Keyboard & mouse',
      gamepadConnected: 'Controller detected',
      noGamepad: 'No controller connected',
    },
    controllerLab: {
      title: 'Controller Lab',
      subtitle: 'Test connected controllers using live Gamepad API readings.',
      connected: 'CONTROLLER CONNECTED',
      disconnected: 'CONTROLLER DISCONNECTED',
      noController: 'Connect a controller over USB or Bluetooth and press any button.',
      buttons: 'Buttons',
      axes: 'Analog axes',
      vibration: 'Vibration',
      vibrationAvailable: 'Supported by this controller',
      vibrationUnavailable: 'Not exposed by this browser or controller',
      testVibration: 'Test vibration',
      browserNote: 'Gamepad API cannot reliably identify whether a controller uses USB or Bluetooth.',
    },
  },
};
