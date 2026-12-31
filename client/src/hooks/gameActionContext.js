import { createContext } from 'react';

export const GameActionContext = createContext({ connected: true, rejection: null, waiting: false });
