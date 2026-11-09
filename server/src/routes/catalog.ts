import { Hono } from 'hono';
import { getCatalogLocal, getCartridgeByUrlLocal } from '../storage/local-store.js';

export const catalogRoute = new Hono();

catalogRoute.get('/', async (c) => {
  const catalog = await getCatalogLocal();
  return c.json(catalog);
});

catalogRoute.get('/random', async (c) => {
  const catalog = await getCatalogLocal();
  if (catalog.recent.length === 0) {
    return c.json({ found: false, entry: null }, 404);
  }
  const randomEntry = catalog.recent[Math.floor(Math.random() * catalog.recent.length)];
  return c.json({ found: true, entry: randomEntry });
});

export const cartridgeRoute = new Hono();

cartridgeRoute.get('/', async (c) => {
  const url = c.req.query('url');
  if (!url) {
    return c.json({ error: 'Paramètre query `url` requis.' }, 400);
  }
  const cartridge = await getCartridgeByUrlLocal(url);
  if (!cartridge) {
    return c.json({ found: false, cartridge: null }, 404);
  }
  return c.json({ found: true, cartridge });
});
