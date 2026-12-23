import { apiRequest } from '../api/http';
import { AUTH_PATH } from './api';

/** Renews the session, whose idle limit then starts over. A 401 means it has already ended. */
export async function postKeepAlive(): Promise<void> {
  await apiRequest(`${AUTH_PATH}/keep-alive`, { method: 'POST' });
}
