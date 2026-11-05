//! The program beside `hearthp` that starts one fenced command in a
//! container: its standard streams and its exit code are the command's.

fn main() {
    std::process::exit(fence::contained::main(std::env::args_os()));
}
