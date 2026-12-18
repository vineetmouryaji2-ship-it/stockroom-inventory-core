
import { useState } from "react";

const API_URL = "https://madhu-stockroom-staging.onrender.com";

type Item = {
  id: number;
  item_name: string;
  quantity: number;
  location: string;
};

function App() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [inventory, setInventory] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Login failed");
      }

      const inventoryResponse = await fetch(`${API_URL}/inventory`);
      const inventoryData = await inventoryResponse.json();

      if (!inventoryResponse.ok) {
        throw new Error(inventoryData.message || "Could not load inventory");
      }

      setInventory(inventoryData.inventory);
      setLoggedIn(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setLoggedIn(false);
    setUsername("");
    setPassword("");
    setInventory([]);
  };

  if (loggedIn) {
    return (
      <div style={styles.page}>
        <header style={styles.header}>
          <h1>StockRoom</h1>
          <button onClick={handleLogout} style={styles.logout}>
            Logout
          </button>
        </header>

        <main style={styles.content}>
          <h2>Inventory Dashboard</h2>
          <p>Welcome, {username}!</p>

          <div style={styles.summary}>
            <h3>Total Products: {inventory.length}</h3>
            <h3>
              Total Quantity:{" "}
              {inventory.reduce((sum, item) => sum + item.quantity, 0)}
            </h3>
          </div>

          <h2>Inventory Details</h2>

          <div style={{ overflowX: "auto" }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.cell}>ID</th>
                  <th style={styles.cell}>Item Name</th>
                  <th style={styles.cell}>Quantity</th>
                  <th style={styles.cell}>Location</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map((item) => (
                  <tr key={item.id}>
                    <td style={styles.cell}>{item.id}</td>
                    <td style={styles.cell}>{item.item_name}</td>
                    <td style={styles.cell}>{item.quantity}</td>
                    <td style={styles.cell}>{item.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {inventory.length === 0 && <p>No inventory records found.</p>}
        </main>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.loginCard}>
        <h1>StockRoom</h1>
        <h2>Team Login</h2>
        <p>Inventory Management System</p>

        <form onSubmit={handleLogin}>
          <input
            style={styles.input}
            type="text"
            placeholder="Team Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />

          <input
            style={styles.input}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <p style={{ color: "red" }}>{error}</p>}

          <button style={styles.loginButton} disabled={loading}>
            {loading ? "Please wait..." : "Login"}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#f1f5f9",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    background: "#12345a",
    color: "white",
    padding: "18px 30px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  content: {
    maxWidth: "1000px",
    margin: "35px auto",
    padding: "20px",
  },
  loginCard: {
    background: "white",
    width: "min(360px, calc(100% - 64px))",
    margin: "100px auto",
    padding: "30px",
    borderRadius: "12px",
    textAlign: "center",
    boxShadow: "0 5px 20px #0002",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "13px",
    margin: "10px 0",
    border: "1px solid #ccc",
    borderRadius: "6px",
  },
  loginButton: {
    width: "100%",
    padding: "13px",
    marginTop: "15px",
    background: "#12345a",
    color: "white",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
  },
  logout: {
    padding: "10px 18px",
    background: "white",
    color: "#12345a",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
  },
  summary: {
    display: "flex",
    flexWrap: "wrap",
    gap: "20px",
    margin: "25px 0",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    background: "white",
  },
  cell: {
    border: "1px solid #ddd",
    padding: "13px",
    textAlign: "left",
  },
};

export default App;

