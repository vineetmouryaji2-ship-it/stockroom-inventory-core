import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { API_URL } from './api';

export const connectSocket = (token: string): Socket => io(API_URL, { auth: { token } });
