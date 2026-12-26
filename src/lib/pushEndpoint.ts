export const isAllowedPushEndpoint = (endpoint: string) => {
  try {
    const { protocol, username, password, port, hostname } = new URL(endpoint);
    return (
      protocol === "https:" &&
      !username &&
      !password &&
      !port &&
      /^(fcm\.googleapis\.com|web\.push\.apple\.com|(.*\.)?push\.services\.mozilla\.com|.*\.notify\.windows\.com)$/.test(
        hostname,
      )
    );
  } catch {
    return false;
  }
};
