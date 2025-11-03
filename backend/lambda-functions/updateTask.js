// updateTask.js
const AWS = require('aws-sdk');
const dynamodb = new AWS.DynamoDB.DocumentClient();

exports.handler = async (event) => {
    const CORS_HEADERS = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*', // Replace '*' with your frontend URL if needed
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Credentials': true
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers: CORS_HEADERS };
    }

    try {
        const taskId = event.pathParameters?.taskId;
        if (!taskId) {
            return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'taskId is required in path parameters' }) };
        }

        const userId = event.requestContext?.authorizer?.claims?.sub;
        if (!userId) {
            return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: 'User not authenticated' }) };
        }

        const body = JSON.parse(event.body || '{}');

        // Get existing task to verify ownership
        const getParams = {
            TableName: process.env.TASKS_TABLE,
            Key: { taskId }
        };
        const existingTask = await dynamodb.get(getParams).promise();

        if (!existingTask.Item) {
            return { statusCode: 404, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Task not found' }) };
        }

        if (existingTask.Item.userId !== userId) {
            return { statusCode: 403, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Unauthorized to update this task' }) };
        }

        // Build update expression
        let updateExpression = 'SET updatedAt = :updatedAt';
        let expressionAttributeValues = { ':updatedAt': new Date().toISOString() };
        let expressionAttributeNames = {};

        const allowedFields = ['title', 'description', 'priority', 'dueDate', 'status'];
        allowedFields.forEach((field) => {
            if (body[field] !== undefined) {
                updateExpression += `, #${field} = :${field}`;
                expressionAttributeValues[`:${field}`] = body[field];
                expressionAttributeNames[`#${field}`] = field;
            }
        });

        const updateParams = {
            TableName: process.env.TASKS_TABLE,
            Key: { taskId },
            UpdateExpression: updateExpression,
            ExpressionAttributeValues: expressionAttributeValues,
            ReturnValues: 'ALL_NEW'
        };

        if (Object.keys(expressionAttributeNames).length > 0) {
            updateParams.ExpressionAttributeNames = expressionAttributeNames;
        }

        const result = await dynamodb.update(updateParams).promise();

        return {
            statusCode: 200,
            headers: CORS_HEADERS,
            body: JSON.stringify({ message: 'Task updated successfully', task: result.Attributes })
        };
    } catch (err) {
        console.error('Error updating task:', err);
        return {
            statusCode: 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({ error: 'Internal server error' })
        };
    }
};
