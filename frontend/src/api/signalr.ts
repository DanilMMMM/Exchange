import * as signalR from '@microsoft/signalr';

class SignalRService {
  private connection: signalR.HubConnection | null = null;
  private currentSymbol: string | null = null;
  private currentUserId: string | null = null;
  private connectPromise: Promise<signalR.HubConnection> | null = null;

  public async connect(): Promise<signalR.HubConnection> {
    if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
      return this.connection;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl('http://localhost:5000/hubs/exchange', {
        accessTokenFactory: () => localStorage.getItem('token') || '',
      })
      .withAutomaticReconnect([0, 1500, 3000, 5000, 10000, 20000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    this.connection.onreconnected(async () => {
      if (this.currentSymbol) {
        try {
          await this.connection?.invoke('SubscribeToMarket', this.currentSymbol);
        } catch {}
      }
      if (this.currentUserId) {
        try {
          await this.connection?.invoke('SubscribeToUser', this.currentUserId);
        } catch {}
      }
    });

    this.connectPromise = (async () => {
      try {
        await this.connection!.start();
        if (this.currentSymbol) {
          await this.connection!.invoke('SubscribeToMarket', this.currentSymbol);
        }
        if (this.currentUserId) {
          await this.connection!.invoke('SubscribeToUser', this.currentUserId);
        }
      } catch (err) {
        console.warn('SignalR initial connection deferred:', err);
      } finally {
        this.connectPromise = null;
      }
      return this.connection!;
    })();

    return this.connectPromise;
  }

  public async subscribeMarket(symbol: string) {
    const prev = this.currentSymbol;
    this.currentSymbol = symbol;
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) return;

    if (prev && prev !== symbol) {
      try {
        await this.connection.invoke('UnsubscribeFromMarket', prev);
      } catch {}
    }
    try {
      await this.connection.invoke('SubscribeToMarket', symbol);
    } catch {}
  }

  public async subscribeUser(userId: string) {
    this.currentUserId = userId;
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) return;
    try {
      await this.connection.invoke('SubscribeToUser', userId);
    } catch {}
  }

  public isConnected(): boolean {
    return this.connection?.state === signalR.HubConnectionState.Connected;
  }

  public getConnection(): signalR.HubConnection | null {
    return this.connection;
  }
}

export const signalRService = new SignalRService();
