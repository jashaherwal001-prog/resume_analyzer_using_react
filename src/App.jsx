import { useState, useEffect } from "react";
import constants, {
  buildPresenceChecklist,
  METRIC_CONFIG,
} from "../constants.js";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const MODEL = "gpt-5.4-nano";

function ListCard({ title, items }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div className="file-info-card">
      <h3 className="text-lg font-bold text-cyan-300 mb-3">{title}</h3>
      <ul className="list-disc pl-5 space-y-2 text-slate-300 text-sm">
        {items.map((item, i) => (
          <li key={i}>{String(item)}</li>
        ))}
      </ul>
    </div>
  );
}

function App() {
  const [aiReady, setAiReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [presenceChecklist, setPresenceChecklist] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const interval = setInterval(() => {
      if (window.puter?.ai?.chat) {
        setAiReady(true);
        setSignedIn(window.puter.auth.isSignedIn());
        clearInterval(interval);
      }
    }, 300);
    return () => clearInterval(interval);
  }, []);

  // Puter errors are often plain objects, so err.message can be undefined
  const errorMessage = (err) =>
    err?.message ||
    err?.error?.message ||
    err?.msg ||
    (typeof err?.error === "string" ? err.error : JSON.stringify(err));

  // Must run directly from a click, or the browser blocks the popup
  const handleSignIn = async () => {
    setError("");
    try {
      // Lets visitors continue with a temporary account, without registering first
      await window.puter.auth.signIn({ attempt_temp_user_creation: true });
      setSignedIn(window.puter.auth.isSignedIn());
    } catch (err) {
      console.error(err);
      setError(`Sign-in failed: ${errorMessage(err)}`);
    }
  };

  const extractPDFText = async (file) => {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const texts = await Promise.all(
      Array.from({ length: pdf.numPages }, async (_, i) => {
        const page = await pdf.getPage(i + 1);
        const content = await page.getTextContent();
        return content.items.map((item) => item.str).join(" ");
      }),
    );
    return texts.join("\n").trim();
  };

  const parseJSONResponse = (reply) => {
    const match = reply.match(/\{[\s\S]*\}/);
    if (!match) throw new Error(`AI did not return JSON: ${reply.slice(0, 200)}`);

    const parsed = JSON.parse(match[0]);
    if (parsed.error) throw new Error(parsed.error);
    if (parsed.overallScore === undefined) {
      throw new Error("AI response has no overallScore");
    }
    return parsed;
  };

  const analyzeResume = async (text) => {
    // A function replacement keeps "$" in the resume from being treated specially
    const prompt = constants.ANALYZE_RESUME_PROMPT.replace(
      "{{DOCUMENT_TEXT}}",
      () => text,
    );

    const response = await window.puter.ai.chat(
      [
        { role: "system", content: "You are an expert resume reviewer..." },
        { role: "user", content: prompt },
      ],
      { model: MODEL },
    );
    console.log("Puter response:", response);

    const content =
      typeof response === "string" ? response : response?.message?.content;
    const reply = Array.isArray(content)
      ? content.map((part) => part.text || "").join("")
      : content || "";

    return parseJSONResponse(reply);
  };

  const reset = () => {
    setUploadedFile(null);
    setAnalysis(null);
    setPresenceChecklist([]);
    setError("");
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      return alert("Please upload a PDF file only.");
    }

    reset();
    setUploadedFile(file);
    setIsLoading(true);

    try {
      const text = await extractPDFText(file);
      if (!text) {
        throw new Error("No text found. This PDF may be a scanned image.");
      }
      setPresenceChecklist(buildPresenceChecklist(text));
      setAnalysis(await analyzeResume(text));
    } catch (err) {
      console.error(err);
      reset();
      setError(errorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-main-gradient p-4 sm:p-6 lg:p-8 flex items-center justify-center">
      <div className="max-w-5xl mx-auto w-full">
        <div className="text-center mb-6">
          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-light bg-gradient-to-r from-cyan-300 via-teal-200 to-sky-300 bg-clip-text text-transparent mb-2">
            AI Resume Analyzer
          </h1>
          <p className="text-slate-300 text-sm sm:text-base">
            Upload your PDF resume and get instant AI feedback
          </p>
        </div>

        {error && <p className="text-red-400 text-center mb-4">{error}</p>}

        {!uploadedFile && (
          <div className="upload-area">
            <div className="upload-zone">
              <div className="text-4xl sm:text-5xl lg:text-6xl mb-4">📄</div>
              <h3 className="text-xl sm:text-2xl text-slate-200 mb-4">
                Upload your resume (PDF only)
              </h3>

              {!signedIn ? (
                <button
                  onClick={handleSignIn}
                  disabled={!aiReady}
                  className="btn-primary disabled:opacity-50"
                >
                  {aiReady ? "Continue with Puter" : "Loading AI..."}
                </button>
              ) : (
                <>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={handleFileUpload}
                    className="hidden"
                    id="file-upload"
                  />
                  <label htmlFor="file-upload" className="inline-block btn-primary">
                    Choose PDF File
                  </label>
                </>
              )}
            </div>
          </div>
        )}

        {isLoading && (
          <div className="p-6 sm:p-8 max-w-md mx-auto text-center">
            <div className="loading-spinner"></div>
            <h3 className="text-lg sm:text-xl text-slate-200 mb-2">
              Analyzing your resume...
            </h3>
          </div>
        )}

        {analysis && uploadedFile && (
          <div className="space-y-6 p-4 sm:px-8 lg:px-16">
            <div className="file-info-card flex flex-col sm:flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-4">
                <span className="text-3xl">📄</span>
                <div>
                  <h3 className="text-xl font-bold text-green-500 mb-1">
                    Analysis Complete
                  </h3>
                  <p className="text-slate-300 text-sm break-all">
                    {uploadedFile.name}
                  </p>
                </div>
              </div>
              <button onClick={reset} className="btn-secondary">
                New Analysis
              </button>
            </div>

            <div className="file-info-card text-center">
              <p className="text-slate-400">Overall Score</p>
              <p className="text-5xl font-bold text-cyan-300 my-2">
                {analysis.overallScore}
              </p>
              <p className="text-slate-300 text-sm">{analysis.summary}</p>
            </div>

            <div className="file-info-card">
              <h3 className="text-lg font-bold text-cyan-300 mb-4">
                Performance Metrics
              </h3>
              <div className="space-y-4">
                {METRIC_CONFIG.map((metric) => {
                  const raw = parseFloat(
                    analysis.performanceMetrics?.[metric.key],
                  );
                  const value = Number.isFinite(raw)
                    ? Math.min(Math.max(raw, 0), 10)
                    : null;
                  return (
                    <div key={metric.key}>
                      <div className="flex justify-between text-sm text-slate-300 mb-1">
                        <span>
                          {metric.icon} {metric.label}
                        </span>
                        <span>{value === null ? "N/A" : `${value}/10`}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-700">
                        <div
                          className={`h-2 rounded-full bg-gradient-to-r ${metric.colorClass}`}
                          style={{ width: `${(value ?? 0) * 10}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <ListCard title="Strengths" items={analysis.strengths} />
              <ListCard title="Improvements" items={analysis.improvements} />
              <ListCard title="Action Items" items={analysis.actionItems} />
              <ListCard title="Pro Tips" items={analysis.proTips} />
              <ListCard title="ATS Checklist" items={analysis.atsChecklist} />
              <ListCard title="Keywords" items={analysis.keywords} />
            </div>

            <div className="file-info-card">
              <h3 className="text-lg font-bold text-cyan-300 mb-3">
                Resume Basics
              </h3>
              <ul className="space-y-2 text-slate-300 text-sm">
                {presenceChecklist.map((item) => (
                  <li key={item.label}>
                    {item.present ? "✅" : "❌"} {item.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;