/*
* <license header>
*/

jest.mock('@adobe/aio-sdk', () => ({
    Core: {
        Logger: jest.fn()
    }
}))

jest.mock('@adobe/aio-lib-db', () => ({
    init: jest.fn()
}))

const { Core } = require('@adobe/aio-sdk')
const { init } = require('@adobe/aio-lib-db')
const action = require('../actions/inventory/index.js')

const mockLoggerInstance = { info: jest.fn(), debug: jest.fn(), error: jest.fn() }
Core.Logger.mockReturnValue(mockLoggerInstance)

const mockCollection = {
    insertOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    get: jest.fn()
}

const mockClient = {
    collection: jest.fn().mockResolvedValue(mockCollection)
}

const mockDb = {
    connect: jest.fn().mockResolvedValue(mockClient)
}

init.mockResolvedValue(mockDb)

beforeEach(() => {
    Core.Logger.mockClear()
    mockLoggerInstance.info.mockReset()
    mockLoggerInstance.debug.mockReset()
    mockLoggerInstance.error.mockReset()
    mockCollection.insertOne.mockReset()
    mockCollection.find.mockReset()
    mockCollection.update.mockReset()
    mockCollection.delete.mockReset()
    mockCollection.get.mockReset()
    mockClient.collection.mockClear()
    mockDb.connect.mockClear()
    init.mockClear()
})

const fakeParams = {
    __ow_headers: { authorization: 'Bearer fake' }
}

describe('inventory', () => {
    test('main should be defined', () => {
        expect(action.main).toBeInstanceOf(Function)
    })

    test('should fail if missing authorization header', async () => {
        const response = await action.main({ operation: 'read' })
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toContain('missing header(s) \'authorization\'')
    })

    test('should fail if missing operation parameter', async () => {
        const response = await action.main(fakeParams)
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toContain('missing parameter(s) \'operation\'')
    })

    test('create operation should create document with valid payload', async () => {
        const payload = { model: 'T', brand: 'B', availableYears: [2022] }
        mockCollection.insertOne.mockResolvedValue({ insertedId: '123', ...payload })

        const response = await action.main({ ...fakeParams, operation: 'create', payload })

        expect(mockCollection.insertOne).toHaveBeenCalledWith(payload)
        expect(response.statusCode).toBe(200)
        expect(response.body).toEqual({ insertedId: '123', ...payload })
    })

    test('create operation should fail with missing fields', async () => {
        const payload = { model: 'T' } // missing brand, availableYears
        const response = await action.main({ ...fakeParams, operation: 'create', payload })
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toContain('Missing required fields')
    })

    test('create operation should fail with invalid availableYears', async () => {
        const payload = { model: 'T', brand: 'B', availableYears: [] } // empty array
        const response = await action.main({ ...fakeParams, operation: 'create', payload })
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toContain('availableYears must be a non-empty array')
    })

    test('create operation should fail without payload', async () => {
        const response = await action.main({ ...fakeParams, operation: 'create' })
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toBe('Missing required fields: model, brand, availableYears')
    })

    test('read operation should find documents', async () => {
        const result = [{ id: '1', name: 'A' }]
        mockCollection.find.mockResolvedValue(result)

        const response = await action.main({ ...fakeParams, operation: 'read', query: { name: 'A' } })

        expect(mockCollection.find).toHaveBeenCalledWith({ name: 'A' })
        expect(response.statusCode).toBe(200)
        expect(response.body).toEqual(result)
    })

    test('update operation should update document', async () => {
        const payload = { name: 'Widget Updated' }
        mockCollection.update.mockResolvedValue(payload)

        const response = await action.main({ ...fakeParams, operation: 'update', id: '123', payload })

        expect(mockCollection.update).toHaveBeenCalledWith('123', payload)
        expect(response.statusCode).toBe(200)
    })

    test('delete operation should delete document', async () => {
        mockCollection.delete.mockResolvedValue(true)

        const response = await action.main({ ...fakeParams, operation: 'delete', id: '123' })

        expect(mockCollection.delete).toHaveBeenCalledWith('123')
        expect(response.statusCode).toBe(200)
    })

    test('get operation should get document by id', async () => {
        const result = { id: '123', name: 'Widget' }
        mockCollection.get.mockResolvedValue(result)

        const response = await action.main({ ...fakeParams, operation: 'get', id: '123' })

        expect(mockCollection.get).toHaveBeenCalledWith('123')
        expect(response.statusCode).toBe(200)
        expect(response.body).toEqual(result)
    })

    test('unknown operation should return 400', async () => {
        const response = await action.main({ ...fakeParams, operation: 'aliens' })
        expect(response.error.statusCode).toBe(400)
        expect(response.error.body.error).toContain('Unknown operation')
    })

    test('database error should return 500', async () => {
        mockCollection.find.mockRejectedValue(new Error('DB Error'))
        const response = await action.main({ ...fakeParams, operation: 'read' })
        expect(response.error.statusCode).toBe(500)
        expect(response.error.body.error).toBe('DB Error')
    })
})
