import { defineConfig } from 'vitest/config';

// spikes/ は node --test で回す使い捨ての試作なので含めない
export default defineConfig({
  test: { include: ['shared/**/*.test.ts', 'app/**/*.test.ts', 'gas/**/*.test.ts'] },
});
