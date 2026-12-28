import { z } from 'zod';

// A strict Content Security Policy reports the schema library's one `new Function` probe.
z.config({ jitless: true });
