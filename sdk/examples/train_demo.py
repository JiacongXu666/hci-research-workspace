"""A simulated training run that streams metrics to the Research Workspace.

Open the experiment page the SDK prints and watch the charts update live.

    python examples/train_demo.py
    python examples/train_demo.py --follows Exp-05 --dataset UCF-101
    python examples/train_demo.py --project "Long-video coherence" --follows "" --dataset ""
    python examples/train_demo.py --crash-at 12000      # see how a crash is shown
    python examples/train_demo.py --no-motivation       # see the "missing motivation" prompt
"""
import argparse
import math
import random
import time

import research_workspace as rw

parser = argparse.ArgumentParser()
parser.add_argument("--project", default="FlickerFree")
parser.add_argument("--create-project", action="store_true", help="create --project if it does not exist")
parser.add_argument("--name", default="Follow-up experiment")
parser.add_argument("--follows", default="Exp-04")
parser.add_argument("--dataset", default="DAVIS-2017")
parser.add_argument("--motivation", default="Check whether the earlier result holds on a different dataset.")
parser.add_argument("--no-motivation", action="store_true")
parser.add_argument("--steps", type=int, default=40000)
parser.add_argument("--log-every", type=int, default=250)
parser.add_argument("--val-every", type=int, default=2500)
parser.add_argument("--sleep", type=float, default=0.12, help="seconds per logged step (simulated)")
parser.add_argument("--crash-at", type=int, default=None)
args = parser.parse_args()

config = {
    "lr": 1e-4,
    "lr_schedule": "linear warm-up + constant",
    "batch_size": 32,
    "gpus": 4,
    "frames": 32,
    "resolution": 256,
    "attention": "motion-guided",
}

run = rw.init(
    args.project,
    name=args.name,
    follows=args.follows or None,
    datasets=[args.dataset] if args.dataset else [],
    create_project=args.create_project,
    motivation=None if args.no_motivation else args.motivation,
    tags=["follow-up"],
    config=config,
    total_steps=args.steps,
)

rng = random.Random(7)
fvd = flicker = None
for step in range(args.log_every, args.steps + 1, args.log_every):
    time.sleep(args.sleep)  # stands in for real training
    if args.crash_at and step >= args.crash_at:
        raise RuntimeError("CUDA out of memory (simulated)")

    frac = step / args.steps
    loss = (0.095 + 0.74 * math.exp(-5 * frac)) * (1 + rng.uniform(-0.045, 0.045))
    lr = 1e-4 * min(1.0, step / 1000)
    run.log(
        {"train/loss": loss, "train/lr": lr, "perf/sec_per_step": 0.88 * (1 + rng.uniform(-0.05, 0.05))},
        step=step,
    )
    if step % args.val_every == 0:
        fvd = (355 + 200 * math.exp(-3.5 * frac)) * (1 + rng.uniform(-0.012, 0.012))
        flicker = (5.3 + 3.6 * math.exp(-3.5 * frac)) * (1 + rng.uniform(-0.02, 0.02))
        run.log({"val": {"fvd": fvd, "flicker": flicker}}, step=step)

if fvd is None:  # run shorter than one validation interval
    rw.finish(results=f"Trained {args.steps:,} steps; no validation yet.")
else:
    rw.finish(results=f"FVD {fvd:.0f} and flicker {flicker:.2f} after {args.steps:,} steps.")
