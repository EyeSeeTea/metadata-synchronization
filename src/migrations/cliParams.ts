export type CliConnection = Readonly<{ baseUrl: string; username: string; password: string }>;

/**
 * Extracts the base URL, username, and password from a full URL string.
 * The URL should be in the format: http://username:password@host:port/path
 */
export function extractConnection(urlString: string): CliConnection {
    const url = new URL(urlString);
    const baseUrl = `${url.protocol}//${url.host}${url.pathname}`;
    const [username, password] =
        url.username && url.password ? [decodeURIComponent(url.username), decodeURIComponent(url.password)] : ["", ""];
    return { baseUrl, username, password };
}
