const AWS = require('aws-sdk');
const dynamodb = new AWS.DynamoDB.DocumentClient();

exports.handler = async (event) => {
  const CORS_HEADERS = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': 'https://d2a9jn3wj5bi5h.cloudfront.net',
    'Access-Control-Allow-Credentials': true,
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ message: 'CORS preflight success' })
    };
  }

  try {
    const taskId = event.pathParameters.taskId;
    const userId = event.requestContext.authorizer.claims.sub;

    if (!process.env.TASKS_TABLE) {
      throw new Error('Missing TASKS_TABLE environment variable');
    }

    // Get the task
    const getParams = {
      TableName: process.env.TASKS_TABLE,
      Key: { taskId } // only partition key
    };

    const existingTask = await dynamodb.get(getParams).promise();

    if (!existingTask.Item) {
      return {
        statusCode: 404,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Task not found' })
      };
    }

    // Verify ownership
    if (existingTask.Item.userId !== userId) {
      return {
        statusCode: 403,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Unauthorized to delete this task' })
      };
    }

    // Delete the task
    const deleteParams = {
      TableName: process.env.TASKS_TABLE,
      Key: { taskId }
    };

    await dynamodb.delete(deleteParams).promise();

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ message: 'Task deleted successfully' })
    };

  } catch (error) {
    console.error('Error deleting task:', error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Internal server error', details: error.message })
    };
  }
};
