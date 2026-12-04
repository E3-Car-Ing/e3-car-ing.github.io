const MiB = 1024 * 1024;
export const fileLimits = { file: 5 * MiB, total: 20 * MiB };
export const databaseName = 'car-ing-attachments';
export const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const attachmentGeneration = state => state.generation || 'initial';
