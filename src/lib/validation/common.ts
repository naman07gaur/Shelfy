import { z } from "zod";

// Our CSP forbids eval. Zod 4 probes `new Function("")` to decide whether to JIT-compile
// object parsers; the probe is caught, but browsers still report a CSP violation.
// jitless skips the probe (every validation module imports this file).
z.config({ jitless: true });

/** Database ids (cuid2, Better Auth ids, our prefixed ids): letters, digits, _ and -. */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, { error: "Invalid id." });
