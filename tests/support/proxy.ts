import net from 'node:net';

/**
 * A TCP proxy in front of the database, so a test can switch the database "off" and "on" without
 * Docker: `stop` drops every connection and refuses new ones, as a stopped server does; `start`
 * accepts again on the same port, as a restarted one does.
 */
export class DatabaseProxy {
    private server: net.Server | null = null;
    private readonly sockets = new Set<net.Socket>();
    private listenPort = 0;

    constructor(private readonly target: { host: string; port: number }) {}

    get port(): number {
        return this.listenPort;
    }

    async start(): Promise<void> {
        const server = net.createServer((client) => {
            const upstream = net.connect(this.target);
            this.sockets.add(client).add(upstream);
            client.pipe(upstream).pipe(client);
            for (const socket of [client, upstream]) {
                socket.on('error', () => {
                    client.destroy();
                    upstream.destroy();
                });
                socket.on('close', () => {
                    this.sockets.delete(socket);
                });
            }
        });
        await new Promise<void>((resolve) => server.listen(this.listenPort, '127.0.0.1', resolve));
        this.listenPort = (server.address() as net.AddressInfo).port;
        this.server = server;
    }

    async stop(): Promise<void> {
        const server = this.server;
        this.server = null;
        for (const socket of this.sockets) {
            socket.destroy();
        }
        if (server !== null) {
            await new Promise<void>((resolve) => {
                server.close(() => {
                    resolve();
                });
            });
        }
    }
}
