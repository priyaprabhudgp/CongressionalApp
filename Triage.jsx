import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, query, onSnapshot, serverTimestamp } from 'firebase/firestore';

// Define Global Variables from Canvas Environment (MANDATORY)
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// --- CRITICAL Mock ML Analysis Function (Phase 2) ---
// Simulates a secure, external API call to a Machine Learning Model
const mockMLAnalysis = (imageFile) => {
  return new Promise((resolve) => {
    // Simulate network delay and ML processing time (HNF3: under 5 seconds)
    const delay = 4500; 
    console.log(`[ML MOCK] Processing image for ${delay / 1000} seconds...`);

    // In a real app, 'imageFile' would be uploaded to a secure endpoint.
    
    // Simulate a structured ML response (FR 2.3)
    const mockResult = {
      modelConfidence: 0.92, // High confidence
      triageStatus: ['Low Risk', 'Medium Risk', 'High Risk'][Math.floor(Math.random() * 3)],
      detectedConditions: [
        { name: 'Eczema', probability: 0.60 },
        { name: 'Psoriasis', probability: 0.25 },
        { name: 'Melanoma', probability: 0.05 }, // Deliberately low to show risk-based triage
        { name: 'Seborrheic Keratosis', probability: 0.08 },
      ],
      // Vetted, non-diagnostic information (FR 3.3)
      educationalInfo: "This is a non-diagnostic analysis based on visual characteristics. Please consult a professional dermatologist for any medical concerns.",
    };

    setTimeout(() => {
      console.log("[ML MOCK] Analysis complete.");
      resolve(mockResult);
    }, delay);
  });
};

// --- Main Application Component ---
export default function App() {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  
  // View State: 'disclaimer', 'analysis', 'history', 'result'
  const [view, setView] = useState('disclaimer'); 
  const [currentImage, setCurrentImage] = useState(null);
  const [currentLocation, setCurrentLocation] = useState('');
  const [analysisResult, setAnalysisResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // --- Phase 1.2: Firebase Initialization & Auth ---
  useEffect(() => {
    if (Object.keys(firebaseConfig).length === 0) {
      console.error("Firebase config is missing.");
      return;
    }

    try {
      const app = initializeApp(firebaseConfig);
      const firestore = getFirestore(app);
      const authInstance = getAuth(app);

      setDb(firestore);
      setAuth(authInstance);

      // Authenticate
      const authenticate = async () => {
        try {
          if (initialAuthToken) {
            await signInWithCustomToken(authInstance, initialAuthToken);
          } else {
            // Fallback to anonymous sign-in if token is unavailable
            await signInAnonymously(authInstance);
          }
        } catch (authError) {
          console.error("Firebase Authentication failed:", authError);
          // Still set ready, but maybe use an anonymous user ID
          if (!authInstance.currentUser) await signInAnonymously(authInstance);
        }
      };

      onAuthStateChanged(authInstance, (user) => {
        if (user) {
          setUserId(user.uid);
        } else {
          // Fallback user ID if anonymous sign-in failed (shouldn't happen)
          setUserId(crypto.randomUUID());
        }
        setIsAuthReady(true);
      });

      authenticate();
    } catch (e) {
      console.error("Firebase initialization failed:", e);
      setIsAuthReady(true); // Allow UI to load even if DB fails
    }
  }, []);

  // --- Phase 5.1: Real-time History Listener ---
  useEffect(() => {
    if (!db || !isAuthReady || !userId) return;

    try {
      // Define the collection path for private user data (MANDATORY STRUCTURE)
      const historyCollectionPath = `/artifacts/${appId}/users/${userId}/scans`;
      const q = query(collection(db, historyCollectionPath));

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const scans = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));
        // Sort by timestamp for display (most recent first)
        scans.sort((a, b) => (b.timestamp?.toMillis() || 0) - (a.timestamp?.toMillis() || 0));
        setHistory(scans);
        console.log(`[Firestore] Loaded ${scans.length} history items.`);
      }, (err) => {
        console.error("Error fetching history:", err);
        setError("Could not load history. Check console for details.");
      });

      return () => unsubscribe(); // Cleanup function

    } catch (e) {
      console.error("Error setting up history snapshot:", e);
    }
  }, [db, isAuthReady, userId]);


  // --- Phase 4.1 & 4.2: Handle Analysis and Save ---
  const handleAnalyze = useCallback(async () => {
    if (!currentImage || !currentLocation || !db || !userId) {
      setError("Please select an image and location before analyzing.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setAnalysisResult(null);

    try {
      // 1. Call the Mock ML API (Simulating H2)
      const result = await mockMLAnalysis(currentImage);
      
      // 2. Prepare the data payload (Phase 2.1)
      const scanData = {
        userId: userId,
        location: currentLocation,
        result: result, // Save the entire structured result
        timestamp: serverTimestamp(),
      };

      // 3. Save to Firestore (Phase 4.2)
      const docRef = doc(collection(db, `/artifacts/${appId}/users/${userId}/scans`));
      await setDoc(docRef, scanData);
      
      setAnalysisResult(result);
      setView('result');

    } catch (e) {
      console.error("Analysis or Saving failed:", e);
      setError("An unexpected error occurred during analysis or data saving.");
    } finally {
      setIsLoading(false);
      setCurrentImage(null);
      setCurrentLocation('');
    }
  }, [currentImage, currentLocation, db, userId]);

  // Utility function to get color for Triage Status (FR 3.2)
  const getStatusColor = (status) => {
    switch (status) {
      case 'High Risk': return 'bg-red-600';
      case 'Medium Risk': return 'bg-yellow-500';
      case 'Low Risk': return 'bg-green-600';
      default: return 'bg-gray-500';
    }
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'High Risk': return 'Immediate Professional Consultation Recommended';
      case 'Medium Risk': return 'Monitor Closely & Consult a Doctor Soon';
      case 'Low Risk': return 'General Monitoring Recommended';
      default: return 'Analysis Inconclusive';
    }
  };

  // --- Sub-Components (Views) ---

  const DisclaimerView = () => ( // Phase 1.4: Mandatory Disclaimer
    <div className="p-8 max-w-lg mx-auto bg-white rounded-xl shadow-2xl space-y-6">
      <h2 className="text-2xl font-bold text-red-700">Medical Disclaimer - Must Read (HNF1)</h2>
      <p className="text-gray-700">
        **CRITICAL:** This application is a **triage and informational tool only**. It uses simulated or mock analytical models and is **NOT a diagnostic medical device**.
      </p>
      <ul className="list-disc list-inside text-gray-700 space-y-2">
        <li>**Do not** use this app for self-diagnosis.</li>
        <li>**Always** consult a licensed dermatologist or medical professional for accurate diagnosis and treatment.</li>
        <li>We take no responsibility for outcomes based on app usage.</li>
      </ul>
      <button 
        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-lg shadow-md transition duration-300"
        onClick={() => setView('analysis')}
      >
        I Understand & Accept (Proceed to Analysis)
      </button>
    </div>
  );

  const AnalysisView = () => ( // Phase 3: Image Capture
    <div className="p-8 max-w-xl mx-auto bg-white rounded-xl shadow-2xl space-y-6">
      <h2 className="text-2xl font-bold text-gray-800">1. Capture Lesion Image (FR 1.1)</h2>
      {/* Image Upload Input */}
      <div className="border-2 border-dashed border-gray-300 p-6 rounded-lg text-center relative">
        <input 
          type="file" 
          accept="image/*" 
          className="absolute inset-0 opacity-0 cursor-pointer" 
          onChange={(e) => {
            const file = e.target.files[0];
            if (file) {
                // Simple Quality Pre-Check (FR 1.2) - real check would be more rigorous
                if (file.size > 5 * 1024 * 1024) { // 5MB limit
                    setError("Image file is too large. Max 5MB.");
                    setCurrentImage(null);
                    return;
                }
                const reader = new FileReader();
                reader.onloadend = () => setCurrentImage(reader.result);
                reader.readAsDataURL(file);
                setError(null);
            }
          }}
        />
        {currentImage ? (
          <img src={currentImage} alt="Preview" className="w-full h-auto object-cover rounded-lg shadow-inner border border-gray-200" />
        ) : (
          <div className="py-8 text-gray-500">
            Click here to upload photo. (FR 1.1: Aim for clear focus and good light)
          </div>
        )}
        {/* Anatomical Tagging (FR 1.3) */}
        <div className="mt-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">2. Lesion Location:</label>
          <select
            value={currentLocation}
            onChange={(e) => setCurrentLocation(e.target.value)}
            className="w-full p-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">-- Select Location --</option>
            <option value="Head">Head / Neck</option>
            <option value="Trunk">Trunk / Torso</option>
            <option value="Upper Limb">Upper Limb (Arms/Hands)</option>
            <option value="Lower Limb">Lower Limb (Legs/Feet)</option>
            <option value="Other">Other</option>
          </select>
        </div>
      </div>

      {error && <div className="p-3 bg-red-100 text-red-700 border border-red-300 rounded-lg">{error}</div>}

      <button 
        className={`w-full font-semibold py-3 px-4 rounded-lg shadow-md transition duration-300 
          ${(currentImage && currentLocation && !isLoading) ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'bg-gray-400 text-gray-600 cursor-not-allowed'}`}
        onClick={handleAnalyze}
        disabled={!currentImage || !currentLocation || isLoading}
      >
        {isLoading ? (
          <div className="flex items-center justify-center">
            <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            Analyzing... (Mocking 4.5s Delay)
          </div>
        ) : '3. Run ML Analysis'}
      </button>

      <button 
        className="w-full text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 rounded-lg transition duration-300"
        onClick={() => setView('history')}
      >
        View Scan History
      </button>
    </div>
  );

  const ResultView = () => { // Phase 4.3: Triage Report
    if (!analysisResult) return <div className="p-8 text-center">No results to display.</div>;

    const { triageStatus, detectedConditions, modelConfidence, educationalInfo } = analysisResult;
    const statusColor = getStatusColor(triageStatus);
    const statusText = getStatusText(triageStatus);
    const highRiskCondition = detectedConditions.find(c => c.name === 'Melanoma');
    
    return (
      <div className="p-8 max-w-xl mx-auto bg-white rounded-xl shadow-2xl space-y-6">
        <h2 className="text-3xl font-extrabold text-gray-800 text-center">Triage Analysis Complete</h2>
        
        {/* Triage Status Box (FR 3.2) */}
        <div className={`p-6 rounded-xl text-white shadow-lg ${statusColor}`}>
          <div className="text-lg font-bold">Triage Status:</div>
          <div className="text-4xl font-black">{triageStatus}</div>
        </div>

        {/* Next Steps (FR 3.2) */}
        <div className="border-t pt-4 space-y-3">
          <h3 className="text-xl font-bold text-gray-800">Next Recommended Steps:</h3>
          <p className="text-lg text-gray-700 font-semibold">{statusText}</p>
          <button className="w-full bg-red-700 hover:bg-red-800 text-white font-semibold py-3 rounded-lg shadow-lg">
            Find a Dermatologist Near Me
          </button>
        </div>
        
        {/* Details and Disclaimer (FR 3.3) */}
        <div className="border-t pt-4">
          <h3 className="text-lg font-bold text-gray-800 mb-2">Model Probability Scores:</h3>
          <ul className="space-y-1">
            {detectedConditions.map((cond, index) => (
              <li key={index} className="flex justify-between text-sm text-gray-700">
                <span>{cond.name}:</span>
                <span className={`${cond.name === 'Melanoma' && cond.probability > 0.1 ? 'font-bold text-red-600' : ''}`}>
                  {(cond.probability * 100).toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-gray-500 border-t pt-3">
            **Disclaimer Reminder:** Model Confidence: {(modelConfidence * 100).toFixed(0)}%. {educationalInfo}
          </p>
        </div>

        <button 
          className="w-full text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 rounded-lg transition duration-300"
          onClick={() => setView('analysis')}
        >
          Start New Analysis
        </button>
      </div>
    );
  };

  const HistoryView = () => ( // Phase 5: History List
    <div className="p-8 max-w-xl mx-auto bg-white rounded-xl shadow-2xl space-y-6">
      <h2 className="text-2xl font-bold text-gray-800">Scan History ({history.length} Entries)</h2>
      <p className="text-sm text-gray-500">User ID: {userId}</p> {/* MANDATORY: Display User ID */}
      
      {history.length === 0 ? (
        <div className="text-center py-10 text-gray-500">No previous scans found.</div>
      ) : (
        <ul className="space-y-4">
          {history.map(scan => (
            <li key={scan.id} className="p-4 border rounded-lg shadow-sm hover:shadow-md transition duration-200">
              <div className="flex justify-between items-center">
                <div className="space-y-1">
                  <p className="font-semibold text-gray-800">Location: {scan.location}</p>
                  <p className="text-xs text-gray-500">
                    Date: {scan.timestamp?.toDate().toLocaleString() || 'Loading Date...'}
                  </p>
                </div>
                <span 
                  className={`px-3 py-1 text-sm font-bold text-white rounded-full ${getStatusColor(scan.result.triageStatus)}`}
                >
                  {scan.result.triageStatus}
                </span>
              </div>
              <button 
                className="mt-2 text-indigo-600 hover:text-indigo-800 text-sm font-medium"
                onClick={() => { setAnalysisResult(scan.result); setView('result'); }}
              >
                View Details
              </button>
            </li>
          ))}
        </ul>
      )}
      <button 
        className="w-full text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 rounded-lg transition duration-300"
        onClick={() => setView('analysis')}
      >
        Back to Analysis
      </button>
    </div>
  );


  // --- Main Render Logic (Phase 1.3) ---
  const renderView = () => {
    if (!isAuthReady) {
      return (
        <div className="text-center p-10">
          <svg className="animate-spin mx-auto h-8 w-8 text-indigo-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <p className="mt-3 text-gray-700">Initializing Secure Services...</p>
        </div>
      );
    }
    
    switch (view) {
      case 'disclaimer':
        return <DisclaimerView />;
      case 'analysis':
        return <AnalysisView />;
      case 'history':
        return <HistoryView />;
      case 'result':
        return <ResultView />;
      default:
        return <DisclaimerView />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="w-full">
        {renderView()}
      </div>
    </div>
  );
}
