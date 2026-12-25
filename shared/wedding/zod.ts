/*
 * The one door to zod for everything the browser also runs. zod speeds itself
 * up by building code from text, and asks the browser if it may; this site's
 * security policy never allows that, so in a browser zod is told not to ask.
 * It has to be said before the first schema is made, hence this file.
 */

import { config, z } from "zod";

if (typeof window !== "undefined") config({ jitless: true });

export { z };
