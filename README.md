# Face Liveness

This project is a **Face Liveness web application** built with **Next.js** and **AWS Rekognition**, using **AWS STS temporary credentials** for secure backend communication. The app uses the `@aws-amplify/ui-react-liveness` component to provide a seamless frontend interface for liveness detection.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Architecture](#architecture)
3. [AWS Setup](#aws-setup)
4. [Frontend Setup](#frontend-setup)
5. [Backend Lambda](#backend-lambda)
6. [How It Works](#how-it-works)

---

## Project Overview

The app allows users to verify if a person is physically present and alive (not a photo or video spoof) by performing **face liveness detection** using AWS Rekognition. The verification process is fully **secure**, as all sensitive AWS credentials are issued as **temporary credentials** via an AWS Lambda backend.

---

## Architecture

User Browser
|
| (1) Request temporary credentials
v
AWS Lambda (Node.js)
|
| (2) AssumeRole -> STS temporary credentials
v
AWS Rekognition
|
| (3) Create Liveness Session
v
User Browser (FaceLivenessDetector)
|
| (4) Submit video/images
v
AWS Rekognition -> Liveness Analysis
|
| (5) Results returned
v
User Browser -> Display result

- **Frontend:** Next.js + React + `@aws-amplify/ui-react-liveness`
- **Backend:** AWS Lambda (Node.js) for STS credentials and Rekognition API
- **AWS Services:** Rekognition, STS, IAM Roles

---

## AWS Setup

1. **Create IAM Role for Rekognition Liveness:**

   - Trust relationship: Lambda can assume this role.
   - Permissions: `rekognition:CreateFaceLivenessSession`, `rekognition:GetFaceLivenessSessionResults`.

2. **Create Lambda Function:**

   - Node.js runtime.
   - Environment variable: `ROLE_ARN` pointing to the Rekognition role.
   - Attach permissions to assume the Rekognition role.

3. **Enable CORS** on Lambda responses.

4. **Optional:** Use API Gateway to expose Lambda as REST endpoints:
   - `/credentials` → GET temporary STS credentials
   - `/create` → GET create liveness session
   - `/get` → GET session results

---

## Frontend Setup

Key Packages

```bash
{
  "@aws-amplify/ui-react": "^6.13.0",
  "@aws-amplify/ui-react-liveness": "^3.4.6",
  "next": "15.1.0",
  "react": "^18.3.0",
  "react-dom": "^18.3.0"
}
```

1. Install dependencies:

```bash
npm install

```

2. Create .env.local in the root:

```bash
NEXT_PUBLIC_API_URL=https://your-api-gateway-url
```

3. Run the development server:

```bash
npm run dev
```

## Backend Lambda

The Lambda handler provides three routes:

**1. GET /credentials** → Returns temporary STS credentials for Rekognition.

**2. GET /create** → Creates a new Face Liveness Session.

**3. GET /get?sessionId=xyz** → Retrieves liveness analysis results.

The Lambda uses:

```bash
const {
  RekognitionClient,
  CreateFaceLivenessSessionCommand,
  GetFaceLivenessSessionResultsCommand
} = require("@aws-sdk/client-rekognition");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");

// Initialize AWS clients
const region = process.env.AWS_REGION || 'us-east-1';
const rekognitionClient = new RekognitionClient({ region });
const stsClient = new STSClient({ region });

// Helper function for structured logs
const log = (level, message, data = {}) => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...data
  }));
};

exports.handler = async (event) => {
  log('INFO', 'Lambda invoked', { eventPath: event.path, method: event.httpMethod });

  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Content-Type': 'application/json'
  };

  // Handle preflight OPTIONS request
  if (event.httpMethod === 'OPTIONS') {
    log('INFO', 'Received OPTIONS request');
    return { statusCode: 200, headers, body: '' };
  }

  const path = event.path || event.rawPath;
  const method = event.httpMethod || event.requestContext?.http?.method;

  try {
    // 🔹 1. GET TEMPORARY CREDENTIALS
    if (path.includes('/credentials') && method === 'GET') {
      log('INFO', 'Assuming temporary role for Rekognition', { roleArn: process.env.ROLE_ARN });

      const credentials = await stsClient.send(new AssumeRoleCommand({
        RoleArn: process.env.ROLE_ARN,
        RoleSessionName: 'liveness-detection-session',
        DurationSeconds: 900
      }));

      log('SUCCESS', 'Temporary credentials created successfully', {
        expiration: credentials.Credentials.Expiration
      });

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          accessKeyId: credentials.Credentials.AccessKeyId,
          secretAccessKey: credentials.Credentials.SecretAccessKey,
          sessionToken: credentials.Credentials.SessionToken,
          expiration: credentials.Credentials.Expiration
        })
      };
    }

    // 🔹 2. CREATE FACE LIVENESS SESSION
    if (path.includes('/create') && method === 'GET') {
      log('INFO', 'Creating Face Liveness Session');

      const command = new CreateFaceLivenessSessionCommand({});
      const response = await rekognitionClient.send(command);

      log('SUCCESS', 'Face Liveness Session created', { sessionId: response.SessionId });

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ sessionId: response.SessionId })
      };
    }

    // 🔹 3. GET SESSION RESULTS
    if (path.includes('/get') && method === 'GET') {
      const sessionId = event.queryStringParameters?.sessionId;

      if (!sessionId) {
        log('ERROR', 'Missing sessionId in request');
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'sessionId is required' })
        };
      }

      log('INFO', 'Fetching liveness results', { sessionId });

      const command = new GetFaceLivenessSessionResultsCommand({ SessionId: sessionId });
      const response = await rekognitionClient.send(command);

      console.log('Liveness results:', JSON.stringify(response, null, 2));

      const isLive = response.Confidence > 90;
      const confidence = response.Confidence;
      const status = response.Status;
      const auditImages = response.AuditImages?.length || 0;

      log('SUCCESS', 'Liveness results retrieved', {
        sessionId,
        isLive,
        confidence,
        status,
        auditImages
      });

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          isLive,
          confidence,
          status,
          auditImages
        })
      };
    }

    // 🔹 4. Route Not Found
    log('WARN', 'Route not found', { path, method });
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Route not found' })
    };

  } catch (error) {
    log('ERROR', 'Unhandled error occurred', { name: error.name, message: error.message, stack: error.stack });
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: error.message,
        type: error.name
      })
    };
  }
};


```

It logs events with structured JSON for easier monitoring.

## How It Works

**1. Initialize Session**

- Frontend calls `/credentials` to get temporary credentials.
- Frontend calls `/create` to start a new liveness session.
- `sessionId` and credentials are passed to `FaceLivenessDetector`.

**2. Liveness Detection**

- User follows instructions to perform a face liveness check.
- `FaceLivenessDetector` handles camera access and data capture.

**3. Get Results**
-Frontend calls `/get?sessionId=xyz` to retrieve results.

- Displays whether the user is live or not with confidence score.

**4. Retry**

- Users can reset and retry without reloading the page.
