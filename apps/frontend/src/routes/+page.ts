// The server answers every unknown address, such as /documents/<id>/, with
// index.html. So that file has to be the fallback page and not this page: only
// the fallback page loads its files from absolute addresses.
export const prerender = false;
