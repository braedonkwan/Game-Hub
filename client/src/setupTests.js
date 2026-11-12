import '@testing-library/jest-dom/vitest';
import { TextEncoder, TextDecoder } from 'node:util';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

Object.assign(globalThis, { TextEncoder, TextDecoder });
afterEach(cleanup);
