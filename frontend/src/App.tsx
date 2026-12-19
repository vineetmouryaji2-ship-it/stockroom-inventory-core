
import { useState } from "react";
import "./App.css";

const API_URL = "https://madhu-stockroom-staging.onrender.com";

interface InventoryItem {
  id: number;
  item_name: string;
  quantity: number;
  location: string;
}

function App() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (!username.trim() || !password.trim()) {
      setError("Please enter both username and password.");
      return;
    }

    setLoading(true);

    try {
      const loginResponse = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const loginData = await loginResponse.json();

      if (!loginResponse.ok || loginData.status !== "OK") {
        setError(loginData.message || "Invalid username or password.");
        return;
      }

      const inventoryResponse = await fetch(`${API_URL}/inventory`);
      const inventoryData = await inventoryResponse.json();

      if (!inventoryResponse.ok || inventoryData.status !== "OK") {
        setError("Login successful, but inventory could not be loaded.");
        return;
      }

      setInventory(inventoryData.inventory || []);
      setLoggedIn(true);
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setLoggedIn(false);
    setUsername("");
    setPassword("");
    setInventory([]);
    setError("");
  };

  const totalQuantity = inventory.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  );

  if (loggedIn) {
    return (
      <div className="dashboard-page">
        <header className="dashboard-header">
          <div className="brand">
            <div className="brand-icon">S</div>
            <div>
              <h2>StockRoom</h2>
              <span>Inventory Management</span>
            </div>
          </div>
          <button className="logout-button" onClick={handleLogout}>
            Log out ↗
          </button>
        </header>

        <main className="dashboard-content">
          <div className="welcome-section">
            <div>
              <span className="eyebrow">OVERVIEW</span>
              <h1>Inventory Dashboard</h1>
              <p>Welcome back! Here's your warehouse inventory.</p>
            </div>
            <span className="live-label">● System Online</span>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span>Total Products</span>
              <h2>{inventory.length}</h2>
              <small>Products in inventory</small>
            </div>
            <div className="stat-card">
              <span>Total Quantity</span>
              <h2>{totalQuantity}</h2>
              <small>Units across warehouses</small>
            </div>
          </div>

          <section className="inventory-card">
            <div className="table-heading">
              <div>
                <h2>Inventory Details</h2>
                <p>Current stock across your warehouses</p>
              </div>
              <span className="item-count">{inventory.length} items</span>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>PRODUCT ID</th>
                    <th>PRODUCT NAME</th>
                    <th>QUANTITY</th>
                    <th>WAREHOUSE</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.length > 0 ? (
                    inventory.map((item) => (
                      <tr key={item.id}>
                        <td>#{item.id}</td>
                        <td className="product-name">{item.item_name}</td>
                        <td>
                          <span className="quantity-pill">{item.quantity}</span>
                        </td>
                        <td>{item.location}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="empty-state">
                        No inventory items found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="visual-top">
          <div className="brand">
            <div className="brand-icon">S</div>
            <div>
              <h2>StockRoom</h2>
              <span>SMART INVENTORY SYSTEM</span>
            </div>
          </div>
          <span className="version-label">WORKSPACE PORTAL</span>
        </div>

        <div className="visual-content">
          <span className="eyebrow light-eyebrow">INVENTORY. SIMPLIFIED.</span>
          <h1>
            Your stock.
            <br />
            Your control.
            <br />
            <span>One platform.</span>
          </h1>
          <p>
            Manage your inventory, monitor warehouse quantities, and keep
            every movement organized in one place.
          </p>

          <div className="warehouse-art" aria-hidden="true">
            <div className="art-glow" />
            <div className="warehouse-building">
              <div className="building-roof" />
              <div className="building-body">
                <div className="warehouse-door">
                  <div />
                  <div />
                  <div />
                </div>
                <div className="building-window" />
              </div>
            </div>
            <div className="box box-one">S</div>
            <div className="box box-two" />
            <div className="box box-three" />
            <div className="art-line" />
          </div>
        </div>

        <div className="visual-footer">
          <span>BUILT FOR BETTER INVENTORY MANAGEMENT</span>
          <span>© 2026 STOCKROOM</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="mobile-brand">
          <div className="brand-icon">S</div>
          <h2>StockRoom</h2>
        </div>

        <div className="login-box">
          <div className="login-heading">
            <span className="eyebrow">WELCOME BACK</span>
            <h1>Sign in to your workspace</h1>
            <p>Enter your team credentials to access your dashboard.</p>
          </div>

          <form onSubmit={handleLogin}>
            <label htmlFor="username">Username</label>
            <div className="input-wrap">
              <span className="input-icon">♙</span>
              <input
                id="username"
                type="text"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
              />
            </div>

            <div className="password-label">
              <label htmlFor="password">Password</label>
            </div>
            <div className="input-wrap">
              <span className="input-icon">⌑</span>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="show-password"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {error && <div className="error-message">{error}</div>}

            <button className="login-button" type="submit" disabled={loading}>
              {loading ? "Signing in..." : "Sign in to StockRoom"}
              {!loading && <span>→</span>}
            </button>
          </form>

          <div className="secure-note">
            <span>◆</span>
            Secure team access
          </div>
        </div>

        <p className="panel-footer">
          Need access? Contact your StockRoom administrator.
        </p>
      </section>
    </main>
  );
}

export default App;


