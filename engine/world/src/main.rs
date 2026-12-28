//! The page process: runs the scripts of one page. The keeper starts it, see `NOTES.md`.
mod frame;
mod jsc;
mod page;
mod sandbox;
mod scan;
mod tree;

const HELP: &str = "owl-world is started by owl-keeper, once for each page.
--page          speaks with it on standard input and output
--check-sandbox what this process can still do";

unsafe extern "C" {
    fn proc_pid_rusage(pid: i32, flavor: i32, room: *mut u64) -> i32;
    fn mach_timebase_info(info: *mut [u32; 2]) -> i32;
}
/// Memory of a process as macOS counts it, now and at most, in MB, and its time of the processor in ms.
pub fn usage(pid: i32) -> (f64, f64, f64) {
    let (mut room, mut base) = ([0u64; 64], [1u32, 1]);
    unsafe {
        proc_pid_rusage(pid, 4, room.as_mut_ptr());
        mach_timebase_info(&mut base);
    }
    let mb = |b: u64| (b as f64 / 104_857.6).round() / 10.0;
    (mb(room[9]), mb(room[30]), (room[2] + room[3]) as f64 * base[0] as f64 / base[1] as f64 / 1e6)
}

fn main() {
    let what = std::env::args().nth(1).unwrap_or_default();
    match what.as_str() {
        "--page" => page::serve(),
        "--check-sandbox" => match sandbox::close() {
            Ok(()) => println!("{}", sandbox::check()),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1);
            }
        },
        _ => {
            eprintln!("{HELP}");
            std::process::exit(2);
        }
    }
}
