use std::sync::{Mutex, MutexGuard, RwLock, RwLockReadGuard, RwLockWriteGuard};

/// Acquires a [`Mutex`] lock, recovering the inner guard if a previous holder panicked
/// instead of cascading lock-poison panics across unrelated IPC commands.
pub fn lock_or_recover<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|err| err.into_inner())
}

/// Acquires a [`RwLock`] read lock, recovering the inner guard if poisoned.
pub fn read_or_recover<T>(lock: &RwLock<T>) -> RwLockReadGuard<'_, T> {
    lock.read().unwrap_or_else(|err| err.into_inner())
}

/// Acquires a [`RwLock`] write lock, recovering the inner guard if poisoned.
pub fn write_or_recover<T>(lock: &RwLock<T>) -> RwLockWriteGuard<'_, T> {
    lock.write().unwrap_or_else(|err| err.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;

    #[test]
    fn recovers_poisoned_mutex_and_rwlock_without_panicking() {
        let mutex = Arc::new(Mutex::new(10u32));
        let mutex_clone = Arc::clone(&mutex);
        let _ = thread::spawn(move || {
            let mut guard = mutex_clone.lock().unwrap();
            *guard = 42;
            panic!("intentional poison");
        })
        .join();
        assert!(mutex.is_poisoned());
        assert_eq!(*lock_or_recover(&mutex), 42);

        let rw = Arc::new(RwLock::new(String::from("before")));
        let rw_clone = Arc::clone(&rw);
        let _ = thread::spawn(move || {
            let mut guard = rw_clone.write().unwrap();
            guard.push_str("-after");
            panic!("intentional rw poison");
        })
        .join();
        assert!(rw.is_poisoned());
        assert_eq!(*read_or_recover(&rw), "before-after");
        write_or_recover(&rw).push_str("-ok");
        assert_eq!(*read_or_recover(&rw), "before-after-ok");
    }
}
