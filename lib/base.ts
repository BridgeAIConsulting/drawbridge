/** The path this site lives under, such as "/meet-with", or "" at the top of a domain. Set from APP_URL when the site is built. */
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Next adds the path to <Link> and redirect(). Plain links, images and fetch() need this. */
export const withBase = (path: string) => basePath + path;
