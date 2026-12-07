const env = import.meta.env;

export const site = {
  name: 'Robot.logic',
  description: 'Estudio de software a medida para pymes: apps, automatizaciones y flujos de trabajo con Claude.',
  motto: 'Tiene su lógica.',
  contactEmail: env.PUBLIC_CONTACT_EMAIL?.trim() || '',
  // Servicio que recibe el formulario (Formspree, Web3Forms…). Sin él, el formulario abre el correo o deja copiar la consulta.
  formEndpoint: env.PUBLIC_FORM_ENDPOINT?.trim() || '',
  formAccessKey: env.PUBLIC_FORM_ACCESS_KEY?.trim() || '',
};

// Datos del titular para el aviso legal y la política de privacidad. Rellenar antes de publicar.
export const legal = {
  holder: '', // nombre y apellidos o razón social
  taxId: '', // NIF o CIF
  address: '', // domicilio
  registry: '', // datos registrales, si es una sociedad
};
export const legalPending = !legal.holder || !legal.taxId || !legal.address || !site.contactEmail;

// Perfiles públicos. Se muestran solo los que tengan URL.
export const social = [
  { label: 'TikTok', url: '' },
  { label: 'Instagram', url: '' },
  { label: 'YouTube', url: '' },
].filter(item => item.url);

export type ServiceIcon = 'app' | 'claude' | 'growth';

export const services = [
  {
    slug: 'apps-y-automatizacion',
    title: 'Apps y automatización',
    icon: 'app' as ServiceIcon,
    headline: 'Una herramienta hecha para vuestro trabajo.',
    summary: 'Aplicaciones internas e integraciones para ordenar procesos y quitar trabajo manual.',
    tags: ['Apps internas', 'Integraciones', 'Paneles'],
    situations: ['Los pedidos llegan por varios canales y alguien pasa los datos a mano.', 'El equipo necesita seguir el estado de cada trabajo en un solo sitio.'],
    deliverables: ['Mapa del proceso y de las herramientas que ya utiliza el equipo.', 'Una primera versión para probar con un caso de vuestro día a día.', 'Criterios acordados para comprobar qué funciona y qué falta.'],
  },
  {
    slug: 'claude-para-empresas',
    title: 'Claude para empresas',
    icon: 'claude' as ServiceIcon,
    headline: 'Un primer flujo de trabajo con Claude.',
    summary: 'Identificamos una tarea, configuramos un piloto y enseñamos al equipo a usarlo.',
    tags: ['Diagnóstico', 'Piloto', 'Formación'],
    situations: ['Preparáis informes a partir de varias fuentes cada semana.', 'Queréis que el equipo use Claude con un método común y revise lo que genera.'],
    deliverables: ['Selección de una tarea con criterios claros para el piloto.', 'Configuración del flujo y definición de qué datos y revisiones necesita.', 'Formación y documentación según el alcance.'],
  },
  {
    slug: 'marketing-digital',
    title: 'Marketing digital',
    icon: 'growth' as ServiceIcon,
    headline: 'Contenido que abre conversaciones.',
    summary: 'Estrategia de contenidos y medición para saber qué piezas generan consultas.',
    tags: ['Contenidos', 'Vídeo corto', 'Medición'],
    situations: ['Publicáis contenido y os cuesta saber de dónde vienen las consultas.', 'Queréis conectar el canal de vídeos con una página que explique qué se puede contratar.'],
    deliverables: ['Revisión de los canales y del recorrido hasta el contacto.', 'Propuesta de contenidos y objetivos según el alcance que acordemos.', 'Una forma de distinguir visitas, consultas y conversaciones comerciales.'],
  },
] as const;

interface Project {
  slug: string;
  title: string;
  status: string;
  kind: string;
  description: string;
  service: (typeof services)[number]['slug'];
  brief: string;
  progress: string;
  demo?: 'editor';
}

export const projects: readonly Project[] = [
  {
    slug: 'editor-de-video',
    title: 'Editor de vídeo a medida',
    status: 'En desarrollo',
    kind: 'App a medida',
    description: 'Un encargo de cliente para desarrollar una herramienta de edición adaptada a su forma de trabajar.',
    service: 'apps-y-automatizacion',
    brief: 'Construir una herramienta a medida para el flujo de edición de un cliente.',
    progress: 'El editor está en desarrollo. La imagen muestra una interfaz ilustrativa con material creado para esta web.',
    demo: 'editor',
  },
];

export const featuredProject = projects[0];

// Fragmentos de vídeos publicados del canal. Las cifras son las que registró el equipo; revisarlas antes de publicar.
export const videos = [
  { slug: 'cinematica', title: '¿Cómo sabe un brazo robot cómo moverse?', topic: 'Cinemática inversa', views: '+210.000 visualizaciones' },
  { slug: 'pid', title: '¿Cómo se queda quieto un dron en el aire?', topic: 'Control PID', views: '+70.000 visualizaciones' },
  { slug: 'omni', title: '¿Cómo se mueve de lado un robot?', topic: 'Ruedas omnidireccionales', views: '' },
  { slug: 'antena', title: 'De la torre a tu tele: cómo viaja una imagen por el aire', topic: 'Ondas y antenas', views: '' },
];

export const stats = [
  { value: '+200.000', label: 'visualizaciones en un solo vídeo del canal' },
  { value: '2', label: 'perfiles: desarrollo de software e ingeniería industrial' },
  { value: '1:1', label: 'habláis con quien construye la herramienta' },
];

export const steps = [
  { title: 'Nos contáis el proceso', text: 'Qué hace hoy el equipo, con qué herramientas y dónde se atasca.' },
  { title: 'Lo dibujamos', text: 'Un mapa del proceso y una propuesta de primera versión con su alcance.' },
  { title: 'Primera versión', text: 'La probáis con un caso real de vuestro día a día, no con datos de ejemplo.' },
  { title: 'Medimos y ajustamos', text: 'Comprobamos con los criterios acordados qué funciona y qué falta.' },
];

// Fundadores. Sin nombre se muestra el perfil; añadir nombre y foto cuando estén decididos.
export const team = [
  { name: '', role: 'Desarrollo de software', text: 'Apps, integraciones y automatización con Claude. Convierte un proceso que se hace a mano en una herramienta que el equipo usa a diario.', dot: 'left' as const },
  { name: '', role: 'Ingeniería industrial superior', text: 'Procesos, máquinas y proyectos técnicos. Mira cada problema como un sistema: entradas, salidas y lo que falla en medio.', dot: 'right' as const },
];

export const serviceUrl = (slug: string) => `/servicios/${slug}/`;
export const projectUrl = (slug: string) => `/proyectos/${slug}/`;
export const contactUrl = (topic: string) => `/contacto/?tema=${encodeURIComponent(topic)}`;
