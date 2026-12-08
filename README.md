# Robot.logic · proyecto comercial y web

Robot.logic es el nombre de trabajo del estudio que quieren poner en marcha los dos hermanos. La web debe convertir el interés que generan sus vídeos en conversaciones sobre proyectos, y mostrar qué sabe hacer el equipo mediante trabajo real.

La documentación interna (estado y decisiones, análisis de mercado y de competencia, comparativa visual) no forma parte de este repositorio, porque es público. Se guarda aparte.

## Oferta de partida

| Qué busca el cliente | Qué puede contratar |
| --- | --- |
| Una herramienta disponible | Una app propia cuando esté lista para ofrecerse a terceros. El editor de vídeo es el primer candidato. |
| Una solución para su negocio | Una app a medida, una web o una automatización. |
| Poner Claude a trabajar en su empresa | Diagnóstico, configuración, un flujo de trabajo piloto y formación, según el alcance. |
| Mejorar su presencia digital | Estrategia, contenidos, gestión de cuentas y medición, según el equipo y alcance acordados. |
| Resolver un problema técnico complejo | Auditoría, estudio de alternativas o un proyecto de ingeniería e integración, con responsabilidades definidas por encargo. |

## Primera versión de la web

Propuesta de recorrido: vídeo → caso o servicio relacionado → equipo → contacto. La portada abriría con una muestra del editor, seguida de una oferta breve y un acceso visible a «Cuéntanos tu proyecto». El editor puede tener una ficha de producto cuando su disponibilidad, soporte y forma de contratación estén definidos.

El caso del editor debe explicar la necesidad real, mostrar un flujo con material autorizado y distinguir el estado actual de los resultados que se puedan medir tras la entrega. El logo de referencia usa azul noche, blanco y cian. La dirección visual debe apoyarse también en tipografía, capturas propias y una jerarquía clara.

Antes de publicar, comprobar el recorrido en móvil, la navegación con teclado, la carga de las páginas y la recepción real de una consulta en el correo compartido. El dominio y el correo se decidirán juntos.

## Ejecutar la primera versión

El sitio usa Astro con salida estática y TypeScript. Requiere Node.js 22.23.4 o posterior. Si tu terminal usa Node 18, ejecuta los comandos con el script del proyecto. En su primer uso instala Node 22 y npm 10 en `.toolchain/`. Necesita el npm del sistema para esa descarga inicial.

```sh
./scripts/with-node npm ci
./scripts/with-node npm run dev
./scripts/with-node npm run check
./scripts/with-node npm run build
```

Con un Node compatible activo (por ejemplo, con `nvm install` y `nvm use`), puedes usar los mismos comandos de npm directamente.

`npm run build` genera `dist/`. Con `npm run preview` se puede revisar esa salida localmente.

### Configuración

Copia `.env.example` a `.env` y rellena lo que ya esté decidido antes de compilar:

| Variable | Para qué sirve |
| --- | --- |
| `SITE_URL` | Dirección pública definitiva. Activa la URL canónica, la imagen absoluta para redes, el sitemap y su enlace en `robots.txt`. |
| `PUBLIC_CONTACT_EMAIL` | Correo del estudio. Aparece en contacto y en los textos legales. |
| `PUBLIC_FORM_ENDPOINT` | Servicio que recibe el formulario (Formspree, Web3Forms…). Con él, las consultas llegan al correo aunque quien escribe no tenga un gestor de correo configurado. |
| `PUBLIC_FORM_ACCESS_KEY` | Solo si el servicio pide la clave dentro del formulario (Web3Forms). |

Sin servicio de formularios, el botón abre el correo con la consulta redactada. Si tampoco hay correo, deja preparar y copiar el texto.

El formulario envía también de dónde llegó la visita: la página de entrada, la web de origen y los parámetros `utm_*` del enlace. Para saber qué vídeo trae cada consulta, usa en cada vídeo un enlace como `https://dominio/?utm_source=tiktok&utm_campaign=cinematica`.

### Publicación

La web se publica en GitHub Pages, en https://robot-logic.github.io. Cada push a `main` la compila y la publica con el workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml). El progreso se puede seguir en la pestaña *Actions* del repositorio.

En GitHub no se usa `.env`. Las variables de la tabla anterior se definen en *Settings* → *Secrets and variables* → *Actions* → *Variables*. Si no hay `SITE_URL`, el workflow usa `https://robot-logic.github.io`.

Para usar un dominio propio:

1. Escríbelo en *Settings* → *Pages* → *Custom domain*.
2. Configura las DNS como indica GitHub.
3. Cambia la variable `SITE_URL` por la nueva dirección.

### Dónde se cambia cada cosa

| Si quieres cambiar… | Edita… |
| --- | --- |
| Servicios, proyectos, vídeos, cifras, pasos, equipo, redes y datos legales | [src/content/site.ts](src/content/site.ts). Las fichas se generan a partir de sus slugs. |
| El logo | [src/components/LogoMark.astro](src/components/LogoMark.astro) y [public/favicon.svg](public/favicon.svg), redibujados a partir de [docs/referencias-visuales/logo-robot-logic.png](docs/referencias-visuales/logo-robot-logic.png). |
| La cabecera animada de la portada | [src/components/HeroRobot.astro](src/components/HeroRobot.astro). |
| El diagrama «antes / después» | [src/components/ProcessFlow.astro](src/components/ProcessFlow.astro). Tiene una composición horizontal y otra vertical para móvil. |
| Colores, tipografías y animaciones | [src/styles/global.css](src/styles/global.css). |
| Los fragmentos de vídeo | [public/media/videos](public/media/videos): 7 s sin audio a 360 × 640, sacados de los vídeos publicados con `ffmpeg`. |

### Antes de publicar

- Rellenar `legal` en `site.ts` (titular, NIF y domicilio). Las páginas legales marcan en ámbar los datos que faltan.
- Confirmar las cifras de visualizaciones de `videos` y `stats`.
- Añadir nombres y fotos del equipo y las URL de las redes en `social`.
- Sustituir la demo del editor por material autorizado.
- Configurar el servicio de formularios y comprobar que una consulta de prueba llega al correo compartido.
- Revisar el recorrido en móvil y con teclado.

### Modelos 3D de la portada

- Brazo robótico: modelo CAD propio del equipo, convertido a glTF y recoloreado con la identidad de Robot.logic (`public/models/brazo-robot-logic.glb`).
- Oficina: muebles, plantas y objetos de [Poly Haven](https://polyhaven.com) (licencia CC0), colocados en Blender y optimizados con glTF Transform (`public/models/oficina.glb`). Texturas de suelo y pared y HDRI también de Poly Haven (`public/textures/`).
- Escritorio, monitor, cinta, mesa y cajas están modelados en código (`src/scripts/cell.ts`).
