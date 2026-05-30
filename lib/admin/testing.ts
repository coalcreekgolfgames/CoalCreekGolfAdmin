export function adminTestingEnabled() {
  return process.env.ENABLE_ADMIN_TESTING_PAGES === 'true'
}
