
import { useState } from "react";

const messageStyles = {
  user: { backgroundColor: "#2563eb", color: "white" },
  assistant: { backgroundColor: "#f3f4f6", color: "#111827" },
  error: { backgroundColor: "#fee2e2", color: "#991b1b" },
};

function App() {
  const [selectedArea, setSelectedArea] = useState(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  const buttonStyle = {
    padding: "16px 32px",
    margin: "12px",
    fontSize: "17px",
    fontWeight: "600",
    borderRadius: "12px",
    border: "1px solid #2563eb",
    backgroundColor: "#2563eb",
    color: "white",
    cursor: "pointer",
    minWidth: "180px",
  };

  async function handleSend(event) {
    event.preventDefault();

    const domain = selectedArea;
    const cleanQuestion = question.trim();

    if (isLoading || !domain || !cleanQuestion) return;

    function appendMessage(role, text) {
      const message = { id: crypto.randomUUID(), area: domain, role, text };
      setMessages((previous) => [...previous, message]);
    }

    setIsLoading(true);
    appendMessage("user", cleanQuestion);
    setQuestion("");

    try {
      const response = await fetch("http://localhost:3001/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, question: cleanQuestion }),
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const { answer } = await response.json();
      if (typeof answer !== "string" || !answer.trim()) {
        throw new Error("Missing answer");
      }

      appendMessage("assistant", answer);
    } catch {
      appendMessage("error", "לא ניתן לקבל תשובה מהשרת. נסו שוב.");
    } finally {
      setIsLoading(false);
    }
  }

  // Check connection to the Backend
  async function checkServer() {
    try {
      const response = await fetch(
        "http://localhost:3001/api/health"
      );

      if (!response.ok) {
        throw new Error("Server returned an error");
      }

      const data = await response.json();
      alert(data.message);
    } catch (error) {
      console.error(error);
      alert("לא ניתן להתחבר לשרת");
    }
  }

  return (
    <div
      dir="rtl"
      style={{
        textAlign: "center",
        margin: "60px auto",
        maxWidth: "850px",
        padding: "0 20px",
      }}
    >
      <h1>⚖️ LegalAssist AI</h1>
      <h2>העוזר המשפטי החכם שלך</h2>

      <p>
        מערכת לסיוע והנגשת מידע משפטי באמצעות בינה מלאכותית.
      </p>

      <h3>בחר תחום משפטי</h3>

      <div>
        <button
          style={buttonStyle}
          onClick={() => setSelectedArea("הוצאה לפועל")}
        >
          הוצאה לפועל
        </button>

        <button
          style={buttonStyle}
          onClick={() => setSelectedArea("דיני תעבורה")}
        >
          דיני תעבורה
        </button>
      </div>

      {selectedArea && (
        <section style={{ marginTop: "30px" }}>
          <h3>תחום נבחר: {selectedArea}</h3>

          <div
            style={{
              border: "1px solid #ddd",
              borderRadius: "12px",
              padding: "20px",
              marginTop: "20px",
              minHeight: "120px",
              textAlign: "right",
            }}
          >
            {messages.length === 0 ? (
              <p>כאן יופיעו השאלות שלך.</p>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  style={{
                    ...messageStyles[message.role],
                    padding: "12px",
                    borderRadius: "10px",
                    marginBottom: "12px",
                    overflowWrap: "anywhere",
                  }}
                >
                  <strong>
                    {message.role === "assistant" && "LegalAssist AI · "}
                    {message.role === "error" && "שגיאה · "}
                    {message.area}:
                  </strong>{" "}
                  {message.text}
                </div>
              ))
            )}
            {isLoading && <p role="status">ממתין לתשובה...</p>}
          </div>

          <form
            onSubmit={handleSend}
            style={{
              display: "flex",
              gap: "10px",
              marginTop: "20px",
            }}
          >
            <input
              type="text"
              value={question}
              onChange={(event) =>
                setQuestion(event.target.value)
              }
              placeholder="כתוב כאן את השאלה המשפטית שלך..."
              aria-label="שאלה משפטית"
              maxLength={2000}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "14px",
                borderRadius: "10px",
                border: "1px solid #ccc",
                fontSize: "16px",
              }}
            />

            <button
              type="submit"
              disabled={isLoading}
              style={{
                ...buttonStyle,
                margin: 0,
                minWidth: "100px",
              }}
            >
              שלח
            </button>
          </form>
        </section>
      )}

      <div style={{ marginTop: "30px" }}>
        <button
          type="button"
          onClick={checkServer}
          style={buttonStyle}
        >
          בדיקת חיבור לשרת
        </button>
      </div>

      <p style={{ marginTop: "40px", color: "#777" }}>
        המערכת מספקת מידע כללי ואינה מחליפה
        ייעוץ משפטי מקצועי.
      </p>
    </div>
  );
}

export default App;
