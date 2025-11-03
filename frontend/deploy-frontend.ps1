# Requires AWS CLI to be installed and configured.
# Run with: .\deploy-frontend.ps1

# --- Configuration ---
$STACK_NAME = "task-management-infrastructure" 
$REGION = "us-east-1" # !! IMPORTANT: Replace with your actual region if different !!
# --- End Configuration ---

Write-Host "Fetching S3 bucket name from stack: $STACK_NAME..."

# 1. Get S3 bucket name from CloudFormation
# Use -replace '\s','' to reliably clean up the text output from AWS CLI
$BUCKET_NAME = (aws cloudformation describe-stacks `
  --stack-name $STACK_NAME `
  --query 'Stacks[0].Outputs[?OutputKey==`FrontendBucketName`].OutputValue' `
  --output text) -replace '\s',''

if (-not $BUCKET_NAME) {
    Write-Error "Could not retrieve the S3 bucket name. Ensure the stack '$STACK_NAME' exists and is deployed."
    exit 1
}

Write-Host "Deploying to S3 bucket: $BUCKET_NAME"

# 2. Upload and Sync files
Write-Host "Starting file synchronization to S3..."

# FIX: Converted to a single line command to avoid PowerShell line continuation parsing issues.
aws s3 sync . s3://${BUCKET_NAME}/ --exclude "*.ps1" --exclude "*.sh" --exclude "*.md" --exclude ".git/*" --exclude "node_modules/*"

Write-Host "File synchronization complete."

# 3. Set explicit MIME types using aws s3 cp with --metadata-directive REPLACE
Write-Host "Setting explicit MIME types for key files..."

# index.html (Single line command)
aws s3 cp s3://${BUCKET_NAME}/index.html s3://${BUCKET_NAME}/index.html --content-type "text/html" --metadata-directive REPLACE

# styles.css (Single line command)
aws s3 cp s3://${BUCKET_NAME}/styles.css s3://${BUCKET_NAME}/styles.css --content-type "text/css" --metadata-directive REPLACE

# app.js (Single line command)
aws s3 cp s3://${BUCKET_NAME}/app.js s3://${BUCKET_NAME}/app.js --content-type "application/javascript" --metadata-directive REPLACE

# 4. Output Success Message & URL
Write-Host ""
Write-Host "================================================"
Write-Host "✅ Frontend deployed successfully! ✅"
Write-Host "Access your application at: http://${BUCKET_NAME}.s3-website-${REGION}.amazonaws.com"
Write-Host "================================================"
