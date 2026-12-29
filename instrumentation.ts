import { restoreMissingDataFromBackups } from './src/lib/backup-recovery';

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await restoreMissingDataFromBackups();
  }
}
