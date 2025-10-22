import { useState, useEffect } from "react";
import { FaceLivenessDetector } from "@aws-amplify/ui-react-liveness";
import { Loader } from "@aws-amplify/ui-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export default function LivenessDetector() {
  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState(null);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState(null);

  useEffect(() => {
    initializeSession();
  }, []);

  // 🔹 Initialize temporary credentials + liveness session
  const initializeSession = async () => {
    try {
      setLoading(true);
      setError("");

      // 1️⃣ Get temporary STS credentials from backend Lambda
      const credResponse = await fetch(`${API_URL}/credentials`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });

      console.log(credResponse);

      if (!credResponse.ok) {
        throw new Error(`Failed to get credentials: ${credResponse.status}`);
      }

      const credData = await credResponse.json();
      setCredentials(credData);
      console.log("✅ Temporary credentials received:", credData);

      // 2️⃣ Create new liveness session from backend
      const sessionResponse = await fetch(`${API_URL}/create`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });

      if (!sessionResponse.ok) {
        throw new Error(`Failed to create session: ${sessionResponse.status}`);
      }

      const sessionData = await sessionResponse.json();
      setSessionId(sessionData.sessionId);
      console.log("🎯 Liveness session created:", sessionData.sessionId);

      setLoading(false);
    } catch (err) {
      console.error("❌ Error initializing session:", err);
      setError("Failed to initialize: " + err.message);
      setLoading(false);
    }
  };

  // 🔹 Handle analysis complete event
  const handleAnalysisComplete = async () => {
    try {
      const response = await fetch(`${API_URL}/get?sessionId=${sessionId}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch results: ${response.status}`);
      }

      const data = await response.json();

      if (data.isLive) {
        setResult(
          `✅ User is live! (Confidence: ${data.confidence.toFixed(2)}%)`
        );
      } else {
        setResult(
          `❌ User is NOT live (Confidence: ${data.confidence.toFixed(2)}%)`
        );
      }
    } catch (err) {
      console.error("Error getting results:", err);
      setError("Failed to get results: " + err.message);
    }
  };

  // 🔹 Handle liveness detection error
  const handleError = (error) => {
    console.error("Liveness detection error:", error);
    setError("Error during liveness check: " + error.message);
  };

  // 🔹 Reset and retry
  const resetCheck = () => {
    setResult("");
    setError("");
    setSessionId(null);
    initializeSession();
  };

  // 🔹 Loading state
  if (loading || !sessionId || !credentials) {
    return (
      <div
        style={{ display: "flex", justifyContent: "center", padding: "50px" }}
      >
        <Loader />
      </div>
    );
  }

  // 🔹 Error state
  if (error) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <h2 style={{ color: "red" }}>Error</h2>
        <p>{error}</p>
        <button
          onClick={resetCheck}
          style={{ padding: "10px 20px", marginTop: "20px" }}
        >
          Try Again
        </button>
      </div>
    );
  }

  // 🔹 Result state
  if (result) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <h2>Results</h2>
        <p style={{ fontSize: "24px", marginTop: "20px" }}>{result}</p>
        <button
          onClick={resetCheck}
          style={{ padding: "10px 20px", marginTop: "20px" }}
        >
          Check Again
        </button>
      </div>
    );
  }
  const customCredentialProvider = async () => {
    // Implement your logic to obtain credentials
    return {
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
      sessionToken: credentials.sessionToken,
      expiration: new Date(credentials.expiration),
    };
  };

  // 🔹 Liveness Detection UI
  return (
    <div style={{ maxWidth: "600px", margin: "0 auto", padding: "20px" }}>
      <h1 style={{ textAlign: "center" }}>Face Liveness Verification</h1>

      {sessionId && credentials && (
        <FaceLivenessDetector
          sessionId={sessionId}
          region="us-east-1"
          onAnalysisComplete={handleAnalysisComplete}
          onError={handleError}
          disableInstructionScreen={false}
          config={{ credentialProvider: customCredentialProvider }}
        />
      )}
    </div>
  );
}
