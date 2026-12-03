//! Keeps the local live model from loading while the computer is short of memory.
//!
//! A local live model is a few GB of weights (Ollama's llama-server, the
//! built-in runtime). Loading it while the system is already swapping only
//! makes the whole machine slower, and on macOS it can starve WindowServer.
//! The check is cheap and cached, because it runs before every live call.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How long one reading is reused before the system is asked again.
const CHECK_TTL: Duration = Duration::from_secs(10);

/// Below this much available memory the live model is not called (platforms
/// without a kernel pressure signal).
#[cfg_attr(target_os = "macos", allow(dead_code))]
const MIN_AVAILABLE_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum MemoryState {
    Normal,
    Low,
}

static LAST_READING: Mutex<Option<(Instant, MemoryState)>> = Mutex::new(None);
/// Set while a low-memory pause is in effect, so the pause is logged and the
/// model released once per episode instead of on every call.
static PAUSED: AtomicBool = AtomicBool::new(false);

/// The current memory state, read at most once every `CHECK_TTL`.
pub(crate) fn current_state() -> MemoryState {
    if let Ok(guard) = LAST_READING.lock() {
        if let Some((at, state)) = *guard {
            if at.elapsed() < CHECK_TTL {
                return state;
            }
        }
    }
    let state = read_state();
    if let Ok(mut guard) = LAST_READING.lock() {
        *guard = Some((Instant::now(), state));
    }
    state
}

/// Records the state seen by a live call. Returns true only on the call that
/// starts a low-memory pause.
pub(crate) fn note_state(state: MemoryState) -> bool {
    match state {
        MemoryState::Low => !PAUSED.swap(true, Ordering::SeqCst),
        MemoryState::Normal => {
            PAUSED.store(false, Ordering::SeqCst);
            false
        }
    }
}

/// macOS publishes the same pressure level that drives the Activity Monitor
/// graph: 1 normal, 2 warning, 4 critical.
fn state_from_pressure(level: i32) -> MemoryState {
    if level >= 2 {
        MemoryState::Low
    } else {
        MemoryState::Normal
    }
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
fn state_from_available(available_bytes: u64) -> MemoryState {
    if available_bytes < MIN_AVAILABLE_BYTES {
        MemoryState::Low
    } else {
        MemoryState::Normal
    }
}

#[cfg(target_os = "macos")]
fn read_state() -> MemoryState {
    // A failed read must not switch the feature off.
    pressure_level().map(state_from_pressure).unwrap_or(MemoryState::Normal)
}

#[cfg(target_os = "macos")]
fn pressure_level() -> Option<i32> {
    let name = b"kern.memorystatus_vm_pressure_level\0";
    let mut value: libc::c_int = 0;
    let mut size = std::mem::size_of::<libc::c_int>();
    // SAFETY: the name is NUL-terminated, `value` is a c_int and `size` holds its size.
    let status = unsafe {
        libc::sysctlbyname(
            name.as_ptr() as *const libc::c_char,
            &mut value as *mut libc::c_int as *mut libc::c_void,
            &mut size,
            std::ptr::null_mut(),
            0,
        )
    };
    (status == 0).then_some(value)
}

#[cfg(not(target_os = "macos"))]
fn read_state() -> MemoryState {
    let mut system = sysinfo::System::new();
    system.refresh_memory();
    let available = system.available_memory();
    if available == 0 {
        // Unknown, not empty.
        return MemoryState::Normal;
    }
    state_from_available(available)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn warning_and_critical_pressure_pause_the_model() {
        assert_eq!(state_from_pressure(1), MemoryState::Normal);
        assert_eq!(state_from_pressure(2), MemoryState::Low);
        assert_eq!(state_from_pressure(4), MemoryState::Low);
    }

    #[test]
    fn little_available_memory_pauses_the_model() {
        assert_eq!(state_from_available(512 * 1024 * 1024), MemoryState::Low);
        assert_eq!(state_from_available(8 * 1024 * 1024 * 1024), MemoryState::Normal);
    }

    #[test]
    fn a_pause_is_reported_once_per_episode() {
        PAUSED.store(false, Ordering::SeqCst);
        assert!(note_state(MemoryState::Low));
        assert!(!note_state(MemoryState::Low));
        assert!(!note_state(MemoryState::Normal));
        assert!(note_state(MemoryState::Low));
        PAUSED.store(false, Ordering::SeqCst);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn reads_the_pressure_level_on_macos() {
        let level = pressure_level().expect("sysctl should answer on macOS");
        assert!(matches!(level, 1 | 2 | 4), "unexpected level {level}");
    }
}
