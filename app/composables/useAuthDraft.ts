export const useAuthDraft = () => {
  const email = useState('auth:draft-email', () => '')

  const rememberEmail = (value: unknown) => {
    if (typeof value === 'string') {
      email.value = value.trim()
    }
  }

  return {
    email,
    rememberEmail
  }
}
