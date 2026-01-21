/*
* <license header>
*/

/**
 * Inventory Action
 * Connects to the 'inventory' collection using @adobe/aio-lib-db.
 */

const { Core } = require('@adobe/aio-sdk')
const { init } = require('@adobe/aio-lib-db')
const { errorResponse, getBearerToken, getIMSBearerToken, stringParameters, checkMissingRequestInputs } = require('../utils')

// main function that will be executed by Adobe I/O Runtime
async function main(params) {
    // create a Logger
    const logger = Core.Logger('main', { level: params.LOG_LEVEL || 'info' })

    try {
        // 'info' is the default level if not set
        logger.info('Calling the inventory action')

        // log parameters, only if params.LOG_LEVEL === 'debug'
        logger.debug(stringParameters(params))

        // check for missing request input parameters and headers
        const requiredParams = ['operation']
        const requiredHeaders = [] // Authorization header is optional now (fallback to service token)
        const errorMessage = checkMissingRequestInputs(params, requiredParams, requiredHeaders)
        if (errorMessage) {
            // return and log client errors
            return errorResponse(400, errorMessage, logger)
        }

        // extract the user Bearer token from the Authorization header
        let token = getBearerToken(params)

        if (!token) {
            logger.info('No user token provided. Falling back to Service Token.')
            try {
                token = await getIMSBearerToken(params.IMS_CLIENT_ID, params.IMS_CLIENT_SECRET, params.IMS_SCOPE)
                logger.info('Successfully retrieved Service Token')
            } catch (e) {
                logger.error('Failed to retrieve Service Token', e)
                return errorResponse(401, 'Authentication failed: No user token and failed to retrieve service token', logger)
            }
        } else {
            logger.info('Using provided User Token')
        }

        // Initialize the DB client
        const db = await init({ namespace: process.env.AIO_RUNTIME_NAMESPACE })

        // Set up a connection
        const client = await db.connect()

        const collection = await client.collection('inventory')

        let result = {}
        const operation = params.operation.toLowerCase()

        switch (operation) {
            case 'create':
                const { model, brand, availableYears } = params.payload || {}
                if (!model || !brand || !availableYears) {
                    return errorResponse(400, 'Missing required fields: model, brand, availableYears', logger)
                }
                if (!Array.isArray(availableYears) || availableYears.length === 0) {
                    return errorResponse(400, 'availableYears must be a non-empty array', logger)
                }
                result = await collection.insertOne(params.payload)
                break
            case 'distinct':
                const { field } = params
                if (!field) throw new Error('Field required for distinct operation')
                const distinctQuery = params.query || {}
                result = await collection.distinct(field, distinctQuery)
                break
            case 'read': // Find by query or find all
                // params.query should be a valid query object or empty for all
                const query = params.query || {}
                const cursor = await collection.find(query)
                result = await cursor.toArray()
                break
            case 'update':
                if (!params.payload || !params.id) throw new Error('Payload and id required for update operation')
                result = await collection.update(params.id, params.payload)
                break
            case 'delete':
                if (!params.id) throw new Error('Id required for delete operation')
                result = await collection.delete(params.id)
                break
            case 'get': // Find by Id
                if (!params.id) throw new Error('Id required for get operation')
                result = await collection.findOne({ id: params.id })
                break
            default:
                return errorResponse(400, `Unknown operation: ${operation}`, logger)
        }

        const response = {
            statusCode: 200,
            body: result
        }

        // log the response status code
        logger.info(`${response.statusCode}: successful request`)
        return response
    } catch (error) {
        // log any server errors
        logger.error(error)
        // return with 500
        return errorResponse(500, error.message, logger)
    }
}

exports.main = main
