const RESERVED_PATHS: ReadonlySet<string> = new Set([
  'admin', 'ads', 'api', 'apple-icon.png', 'bookmarks', 'comment', 'contact',
  'cookies', 'download', 'embed', 'explore', 'hashtag', 'help', 'home', 'i',
  'icon.png', 'lists', 'maintenance', 'messages', 'notifications', 'post',
  'privacy', 'search', 'settings', 'shop', 'terms', 'wallet', 'coins',
  'trends', 'premium', 'analytics', 'login', 'signup', 'register', 'compose',
  'about', 'status', 'jobs', 'faq', 'support', 'verify', 'reset-password',
  'recover', 'invite', 'developers', 'downloads', 'tos', 'guidelines',
]);

export function isReservedPath(name: string): boolean {
  return RESERVED_PATHS.has(name.toLowerCase());
}

