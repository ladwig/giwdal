/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // printed QR codes point at /playground/1, /2, /3: serve the matching static page from public/playground
  async rewrites() {
    return [{ source: '/playground/:n(\\d+)', destination: '/playground/:n.html' }]
  },
}
 
export default nextConfig
