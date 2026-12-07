import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';

// SITE_URL es la dirección pública definitiva (por ejemplo, https://robotlogic.es). Con ella se generan
// la URL canónica, la imagen absoluta para redes y el sitemap. Sin ella, la web se compila igual.
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
const site = env.SITE_URL?.trim() || undefined;

export default defineConfig({
  site,
  integrations: site ? [sitemap({ filter: page => !page.endsWith('/404/') })] : [],
});
