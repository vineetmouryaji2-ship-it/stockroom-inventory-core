
import { useState } from "react";
import "./App.css";

const API_URL = "https://madhu-stockroom-staging.onrender.com";

interface InventoryItem {
  id: number;
  item_name: string;
  quantity: number;
  location: string;
}

type TransferStatus = "DRAFT" | "DISPATCHED" | "RECEIVED";

interface Transfer {
  id: number;
  itemName: string;
  quantity: number;
  sourceWarehouse: string;
  destination: string;
  status: TransferStatus;
  createdAt?: string;
}

interface TransferResponse {
  status: string;
  totalTransfers: number;
  stockInTransit: number;
  transfers: Transfer[];
}

function App() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [stockInTransit, setStockInTransit] = useState(0);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [transferSuccess, setTransferSuccess] = useState("");

  const [itemName, setItemName] = useState("");
  const [transferQuantity, setTransferQuantity] = useState("1");
  const [sourceWarehouse, setSourceWarehouse] = useState("");
  const [destination, setDestination] = useState("");

  const loadTransfers = async () => {
    const response = await fetch(`${API_URL}/transfers`);
    const data: TransferResponse = await response.json();

    if (!response.ok || data.status !== "OK") {
      throw new Error("Could not load transfers.");
    }

    setTransfers(data.transfers || []);
    setStockInTransit(Number(data.stockInTransit || 0));
  };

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

      try {
        await loadTransfers();
      } catch {
        setTransferError("Could not load transfers. Please refresh the list.");
      }

      setLoggedIn(true);
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTransfer = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    setTransferError("");
    setTransferSuccess("");

    if (!itemName.trim() || !sourceWarehouse.trim() || !destination.trim()) {
      setTransferError("Please complete all transfer fields.");
      return;
    }

    if (sourceWarehouse.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setTransferError("Source and destination warehouses must be different.");
      return;
    }

    const quantity = Number(transferQuantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      setTransferError("Enter a valid positive whole-number quantity.");
      return;
    }

    setTransferLoading(true);

    try {
      const response = await fetch(`${API_URL}/transfers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemName: itemName.trim(),
          quantity,
          sourceWarehouse: sourceWarehouse.trim(),
          destination: destination.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not create transfer.");
      }

      await loadTransfers();

      setItemName("");
      setTransferQuantity("1");
      setSourceWarehouse("");
      setDestination("");
      setTransferSuccess("Transfer created successfully as Draft.");
    } catch (err) {
      setTransferError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setTransferLoading(false);
    }
  };

  const handleTransferAction = async (
    transferId: number,
    action: "dispatch" | "receive"
  ) => {
    setTransferError("");
    setTransferSuccess("");
    setTransferLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/transfers/${transferId}/${action}`,
        { method: "PATCH" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || `Could not ${action} transfer.`);
      }

      await loadTransfers();

      setTransferSuccess(
        action === "dispatch"
          ? `Transfer #${transferId} dispatched successfully.`
          : `Transfer #${transferId} received successfully.`
      );
    } catch (err) {
      setTransferError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setTransferLoading(false);
    }
  };

  const handleLogout = () => {
    setLoggedIn(false);
    setUsername("");
    setPassword("");
    setInventory([]);
    setTransfers([]);
    setStockInTransit(0);
    setError("");
    setTransferError("");
    setTransferSuccess("");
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
            <div className="stat-card">
              <span>Stock in Transit</span>
              <h2>{stockInTransit}</h2>
              <small>Units currently dispatched</small>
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

          <section className="inventory-card transfers-section">
            <div className="table-heading">
              <div>
                <span className="eyebrow">WAREHOUSE OPERATIONS</span>
                <h2>Stock Transfers</h2>
                <p>Move stock between warehouses and track every movement.</p>
              </div>
              <button
                type="button"
                className="refresh-button"
                disabled={transferLoading}
                onClick={async () => {
                  setTransferError("");
                  setTransferSuccess("");
                  setTransferLoading(true);
                  try {
                    await loadTransfers();
                  } catch {
                    setTransferError("Could not refresh transfers.");
                  } finally {
                    setTransferLoading(false);
                  }
                }}
              >
                ↻ Refresh
              </button>
            </div>

            <div className="transfer-summary">
              <div>
                <span>Stock in Transit</span>
                <strong>{stockInTransit}</strong>
                <small>Units dispatched, awaiting receipt</small>
              </div>
              <div>
                <span>Total Transfers</span>
                <strong>{transfers.length}</strong>
                <small>All transfer records</small>
              </div>
              <div>
                <span>Awaiting Dispatch</span>
                <strong>
                  {transfers.filter((t) => t.status === "DRAFT").length}
                </strong>
                <small>Draft transfers</small>
              </div>
            </div>

            <div className="transfer-form-area">
              <h3>Create New Transfer</h3>
              <p>Enter the product and warehouse details below.</p>

              <form className="transfer-form" onSubmit={handleCreateTransfer}>
                <div className="transfer-field">
                  <label htmlFor="transfer-item">Product name</label>
                  <input
                    id="transfer-item"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Samsung Galaxy"
                    required
                  />
                </div>

                <div className="transfer-field">
                  <label htmlFor="transfer-quantity">Quantity</label>
                  <input
                    id="transfer-quantity"
                    type="number"
                    min="1"
                    step="1"
                    value={transferQuantity}
                    onChange={(e) => setTransferQuantity(e.target.value)}
                    required
                  />
                </div>

                <div className="transfer-field">
                  <label htmlFor="source-warehouse">From warehouse</label>
                  <input
                    id="source-warehouse"
                    value={sourceWarehouse}
                    onChange={(e) => setSourceWarehouse(e.target.value)}
                    placeholder="e.g. Warehouse A"
                    required
                  />
                </div>

                <div className="transfer-field">
                  <label htmlFor="destination-warehouse">To warehouse</label>
                  <input
                    id="destination-warehouse"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g. Warehouse B"
                    required
                  />
                </div>

                <button
                  className="transfer-create-button"
                  type="submit"
                  disabled={transferLoading}
                >
                  {transferLoading ? "Please wait..." : "+ Create Transfer"}
                </button>
              </form>
            </div>

            {transferError && (
              <div className="transfer-message transfer-error">
                {transferError}
              </div>
            )}

            {transferSuccess && (
              <div className="transfer-message transfer-success">
                {transferSuccess}
              </div>
            )}

            <div className="transfer-history">
              <div className="table-heading">
                <div>
                  <h3>Transfer History</h3>
                  <p>Monitor dispatch and receipt status.</p>
                </div>
                <span className="item-count">
                  {transfers.length} transfers
                </span>
              </div>

              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>TRANSFER ID</th>
                      <th>PRODUCT</th>
                      <th>QUANTITY</th>
                      <th>FROM</th>
                      <th>TO</th>
                      <th>STATUS</th>
                      <th>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfers.length > 0 ? (
                      transfers.map((transfer) => (
                        <tr key={transfer.id}>
                          <td>#{transfer.id}</td>
                          <td className="product-name">{transfer.itemName}</td>
                          <td>
                            <span className="quantity-pill">
                              {transfer.quantity}
                            </span>
                          </td>
                          <td>{transfer.sourceWarehouse}</td>
                          <td>{transfer.destination}</td>
                          <td>
                            <span
                              className={`transfer-status status-${transfer.status.toLowerCase()}`}
                            >
                              {transfer.status}
                            </span>
                          </td>
                          <td>
                            {transfer.status === "DRAFT" && (
                              <button
                                className="transfer-action-button dispatch-button"
                                disabled={transferLoading}
                                onClick={() =>
                                  handleTransferAction(transfer.id, "dispatch")
                                }
                              >
                                Dispatch
                              </button>
                            )}

                            {transfer.status === "DISPATCHED" && (
                              <button
                                className="transfer-action-button receive-button"
                                disabled={transferLoading}
                                onClick={() =>
                                  handleTransferAction(transfer.id, "receive")
                                }
                              >
                                Receive
                              </button>
                            )}

                            {transfer.status === "RECEIVED" && (
                              <span className="completed-label">
                                ✓ Completed
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="empty-state">
                          No transfers yet. Create your first transfer above.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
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
                required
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
                required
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



