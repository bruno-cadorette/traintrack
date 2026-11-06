// Extends app.json. WEB_BASE_URL sets the path the web build is served under,
// e.g. "/traintrack" for GitHub Pages; left unset, the site is served from "/".
module.exports = ({ config }) => {
  const baseUrl = process.env.WEB_BASE_URL;
  if (!baseUrl) return config;
  return {
    ...config,
    experiments: { ...config.experiments, baseUrl },
  };
};
