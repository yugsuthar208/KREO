export const CallTimingConfig = {
  // Wait this long after the call goes OFFHOOK before starting audio playback (to prevent awkward silence or dropping audio while user brings phone to ear)
  POST_CONNECTION_DELAY_MS: 3000,
  
  // How long KREO stays in "passive listening" mode before wrapping up the call
  PASSIVE_LISTENING_WINDOW_MS: 7000,

  // Maximum time to wait for a call to go OFFHOOK before assuming it failed or user rejected
  CALL_TIMEOUT_MS: 30000,

  // Audio Prebuffer wait timeout (if TTS fails to generate)
  TTS_PREBUFFER_TIMEOUT_MS: 10000,
}
