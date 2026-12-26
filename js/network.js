export class NetworkManager {
  constructor(onMessage, onConnected, onDisconnected) {
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest' | null
    this.roomCode = null;
    this.onMessage = onMessage;
    this.onConnected = onConnected;
    this.onDisconnected = onDisconnected;
  }

  isOnline() {
    return this.role !== null && this.conn && this.conn.open;
  }

  createRoom(onRoomReady, onError) {
    this.disconnect();
    this.role = 'host';
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    this.roomCode = `HM-${randomNum}`;

    this.peer = new Peer(this.roomCode);

    this.peer.on('open', (id) => {
      if (onRoomReady) onRoomReady(id);
    });

    this.peer.on('connection', (connection) => {
      this.conn = connection;
      this.setupConnectionEvents();
    });

    this.peer.on('error', (err) => {
      if (onError) onError(err);
    });
  }

  joinRoom(code, onStatus, onError) {
    this.disconnect();
    this.role = 'guest';
    this.roomCode = code.trim().toUpperCase();

    this.peer = new Peer();

    this.peer.on('open', () => {
      if (onStatus) onStatus('Připojuji se k místnosti...');
      this.conn = this.peer.connect(this.roomCode, { reliable: true });
      this.setupConnectionEvents();
    });

    this.peer.on('error', (err) => {
      if (onError) onError(err);
    });
  }

  setupConnectionEvents() {
    if (!this.conn) return;

    this.conn.on('open', () => {
      if (this.onConnected) this.onConnected(this.role);
    });

    this.conn.on('data', (data) => {
      if (this.onMessage) this.onMessage(data);
    });

    this.conn.on('close', () => {
      if (this.onDisconnected) this.onDisconnected();
    });
  }

  send(type, payload = {}) {
    if (this.isOnline()) {
      this.conn.send({ type, payload });
    }
  }

  disconnect() {
    if (this.conn) {
      try { this.conn.close(); } catch (e) {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (e) {}
      this.peer = null;
    }
    this.role = null;
    this.roomCode = null;
  }
}
