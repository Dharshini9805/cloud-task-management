const AWS = require('aws-sdk');

const ses = new AWS.SES();
const sns = new AWS.SNS();

exports.handler = async (event) => {
    try {
        for (const record of event.Records) {
            const { eventName, dynamodb } = record;

            if (eventName === 'INSERT' || eventName === 'MODIFY') {
                const newImage = dynamodb.NewImage;
                const task = AWS.DynamoDB.Converter.unmarshall(newImage);

                console.log('📝 New task:', task);

                // Check if task is due within 24 hours
                const dueDate = new Date(task.dueDate);
                const now = new Date();
                const hoursDiff = (dueDate.getTime() - now.getTime()) / (1000 * 3600);

                console.log(`⏰ Task ${task.title} due in ${hoursDiff.toFixed(2)} hours`);

                if (hoursDiff > 0 && hoursDiff <= 24 && task.status !== 'completed') {

                    // Send email only if userEmail exists
                    if (task.userEmail) {
                        await sendReminderEmail(task);
                    } else {
                        console.log(`⚠️ Skipping email for task "${task.title}" - userEmail not defined`);
                    }

                    // Always send SNS notification (optional)
                    await publishNotification(task);
                }
            }
        }

        return {
            statusCode: 200,
            body: JSON.stringify('Notifications processed successfully')
        };

    } catch (error) {
        console.error('❌ Error processing notifications:', error);
        throw error;
    }
};

async function sendReminderEmail(task) {
    const emailParams = {
        Destination: {
            ToAddresses: [task.userEmail]
        },
        Message: {
            Body: {
                Html: {
                    Charset: 'UTF-8',
                    Data: `
                        <h2>Task Reminder</h2>
                        <p>Your task "<strong>${task.title}</strong>" is due on ${new Date(task.dueDate).toLocaleString()}.</p>
                        <p><strong>Description:</strong> ${task.description}</p>
                        <p><strong>Priority:</strong> ${task.priority}</p>
                        <p>Please complete this task as soon as possible.</p>
                    `
                }
            },
            Subject: {
                Charset: 'UTF-8',
                Data: `Task Reminder: ${task.title}`
            }
        },
        Source: process.env.FROM_EMAIL
    };

    try {
        await ses.sendEmail(emailParams).promise();
        console.log(`✅ Reminder email sent to ${task.userEmail}`);
    } catch (error) {
        console.error('❌ Error sending email:', error);
    }
}

async function publishNotification(task) {
    const message = {
        taskId: task.taskId,
        title: task.title,
        dueDate: task.dueDate,
        priority: task.priority
    };

    const snsParams = {
        TopicArn: process.env.SNS_TOPIC_ARN,
        Message: JSON.stringify(message),
        Subject: `Task Reminder: ${task.title}`
    };

    try {
        await sns.publish(snsParams).promise();
        console.log('✅ SNS notification published successfully');
    } catch (error) {
        console.error('❌ Error publishing SNS notification:', error);
    }
}
