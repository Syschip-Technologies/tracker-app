import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import { executeD1Batch } from '../client';

export function buildStoryDevelopmentResetStatements(userId: string, updatedAt: string): D1BatchStatement[] {
  return [
    { sql: 'DELETE FROM story_commit_guards WHERE user_id=?', params: [userId] },
    { sql: 'DELETE FROM story_ingestion_attempts WHERE user_id=?', params: [userId] },
    { sql: 'DELETE FROM story_ingestion_drafts WHERE user_id=?', params: [userId] },
    { sql: 'DELETE FROM story_events WHERE user_id=?', params: [userId] },
    { sql: 'DELETE FROM story_phases WHERE user_id=?', params: [userId] },
    { sql: 'DELETE FROM home_resurfacing_daily_cache WHERE user_id=?', params: [userId] },
    {
      sql: `INSERT INTO user_preferences (user_id,prefs,updated_at)
        VALUES (?,json_object('lifeSetupDismissed',json('false'),'lifeSetupFirstRunOffered',json('false'),'lifeSetupNextStepShown',json('false')),?)
        ON CONFLICT(user_id) DO UPDATE SET
          prefs=json_set(CASE WHEN json_valid(prefs) THEN prefs ELSE '{}' END, '$.lifeSetupDismissed', json('false'),
            '$.lifeSetupFirstRunOffered', json('false'), '$.lifeSetupNextStepShown', json('false')),
          updated_at=excluded.updated_at`,
      params: [userId, updatedAt]
    }
  ];
}

export async function resetStoryForDevelopment(userId: string) {
  await executeD1Batch(buildStoryDevelopmentResetStatements(userId, new Date().toISOString()));
}
