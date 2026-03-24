import { getTableName } from 'drizzle-orm'
import { appSettings } from './app-settings'
import { operationLogs } from './logs'
import { productAttributes, products } from './products'
import { publishProducts, publishTasks } from './publish'
import { attributeMappings, categoryMappings, defaultValueRules } from './rules'
import { sourceProducts, sourceSnapshots } from './source-products'
import { storeAuthorizations, stores } from './stores'

export { appSettings } from './app-settings'
export { operationLogs } from './logs'
export { productAttributes, products } from './products'
export { publishProducts, publishTasks } from './publish'
export { attributeMappings, categoryMappings, defaultValueRules } from './rules'
export { sourceProducts, sourceSnapshots } from './source-products'
export { storeAuthorizations, stores } from './stores'

export const schema = {
  appSettings,
  stores,
  storeAuthorizations,
  sourceProducts,
  sourceSnapshots,
  products,
  productAttributes,
  publishProducts,
  publishTasks,
  categoryMappings,
  attributeMappings,
  defaultValueRules,
  operationLogs
}

export const schemaTableNames = Object.values(schema).map((table) => getTableName(table))
