import type { AppDatabase } from '../db/client'
import {
  executePublishRecord,
  getPublishDetailById,
  type PublishServiceDependencies
} from '../services/publish/publish-service'
import type { TaskQueue } from './queue'

export async function runPublishTask(
  db: AppDatabase,
  publishRecordId: string,
  options: { taskQueue: TaskQueue; taskId: string; taskAlreadyStarted?: boolean } & PublishServiceDependencies
) {
  await executePublishRecord(db, publishRecordId, {
    ...options,
    executionTask: {
      taskId: options.taskId,
      skipStart: options.taskAlreadyStarted === true
    }
  })

  return getPublishDetailById(db, publishRecordId)
}
