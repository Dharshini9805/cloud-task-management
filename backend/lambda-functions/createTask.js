const AWS = require('aws-sdk');
// ✅ CORRECTED: Use the standard CommonJS require for the v4 function from the 'uuid' package
const { v4: uuidv4 } = require('uuid'); 

const dynamodb = new AWS.DynamoDB.DocumentClient();

exports.handler = async (event) => {
    const CORS_HEADERS = {
        'Content-Type': 'application/json',
        // NOTE: If you are using CloudFront, you should usually set this to the CloudFront URL
        // or keep it as '*' if the CloudFront distribution handles security/caching.
        'Access-Control-Allow-Origin': 'https://d2a9jn3wj5bi5h.cloudfront.net', 
        
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Credentials': true,
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' 
    };

    if (event.httpMethod === 'OPTIONS') {
        return {
            statusCode: 200,
            headers: CORS_HEADERS
        };
    }

    try {
        // The uuidv4 is now loaded synchronously, so this check is no longer needed:
        // if (!uuidv4) {
        //      throw new Error('UUID module failed to load during initialization.');
        // }

        const body = JSON.parse(event.body);
        const userId = event.requestContext?.authorizer?.claims?.sub;
        
        // Validate required fields and userId
        if (!userId || !body.title || !body.description || !body.priority || !body.dueDate) {
            return {
                statusCode: 400,
                headers: CORS_HEADERS,
                body: JSON.stringify({
                    error: 'Missing required fields or user ID is unavailable (check authorizer configuration).',
                    details: {
                        userId: userId ? 'Found' : 'Missing',
                        fields: {
                            title: !!body.title,
                            description: !!body.description,
                            priority: !!body.priority,
                            dueDate: !!body.dueDate
                        }
                    }
                })
            };
        }

        const taskId = uuidv4();
        const createdAt = new Date().toISOString();
        
        const task = {
            taskId: taskId,
            userId: userId,
            title: body.title,
            description: body.description,
            priority: body.priority,
            dueDate: body.dueDate,
            status: 'pending',
            createdAt: createdAt,
            updatedAt: createdAt
        };

        const params = {
            TableName: process.env.TASKS_TABLE, 
            Item: task
        };

        await dynamodb.put(params).promise();

        return {
            statusCode: 201,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                message: 'Task created successfully',
                task: task
            })
        };

    } catch (error) {
        console.error('Error creating task:', error);
        return {
            statusCode: 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                error: 'Internal server error during task creation',
                details: error.message
            })
        };
    }
};