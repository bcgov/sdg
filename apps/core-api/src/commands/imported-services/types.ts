import type { ServiceContentInput } from '../../services/service-content.schemas.js';

/** A service the portal listed before staff could write guides: its original id and its draft's content. */
export interface ImportedService {
  id: string;
  content: ServiceContentInput;
}
