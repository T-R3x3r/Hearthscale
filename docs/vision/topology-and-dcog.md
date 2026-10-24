# Topology for swarms, and Distributed Cognition

Status: exploratory notes, October 2026. Nothing in this file is implemented. The founder marks topology as an area of focus for swarms. The short version is in the section "Topology is a focus area for swarms" of [plan.md](plan.md).

## What a topology is

A topology describes which agents talk to which agents. Each agent is a node, and each channel is a link between nodes. Agents with the same models and a different topology can give very different results.

| Topology        | Shape                                      | Example                                             |
| --------------- | ------------------------------------------ | --------------------------------------------------- |
| Chain           | A → B → C                                  | Each agent improves the work of the agent before it |
| Star            | One hub, many workers                      | An orchestrator with workers                        |
| Tree            | Hubs with sub-hubs                         | Planners with sub-planners                          |
| Fully connected | Each agent talks to each agent             | Debate between agents                               |
| Ring            | Each agent talks to its two neighbours     | Messages go around a circle                         |
| Islands         | Groups with rare exchange                  | Evolutionary search (AlphaEvolve, FunSearch)        |
| Blackboard      | All agents read and write one shared space | The shared board of a swarm                         |

The communication method is the second part. It defines what agents send (full text, a summary, a vote, a number or internal vectors), how often they send it, and how the receiver combines it.

Other research on this question, from 2024–2025:

- GPTSwarm treats a group of agents as a graph and optimises its links.
- MacNet tested chains, stars, trees and other shapes with up to approximately 1,000 agents. Irregular "small-world" shapes did well.
- G-Designer and AgentPrune learn which links a task needs and remove the other links to save tokens.
- A Google, DeepMind and MIT study found that designs without a central check let errors spread further. Multi-agent setups lost up to 70% on step-by-step planning tasks.

## Distributed Cognition, Inc.

Distributed Cognition, Inc. ("dcog", [distributed.inc](https://distributed.inc/)) is a small, early research lab. It is not a compute-sharing company. Its thesis is that many different small models that communicate well can be better than one large model. It calls this "Topological Super Intelligence" (TSI): select the right topology and the right communication method for each task.

In October 2026, the lab had four members on Hugging Face and two GitHub repositories with one star each. This research found no funding or press. Nobody had reviewed its papers yet.

### What it published

- **Memo, "our imperative duty to exist" (22 October 2026).** Intelligence must come from many diverse, communicating models, as human collective intelligence does. LLMs from different labs make the same errors, because the labs use similar data and similar post-training. The memo states: "At distributed cognition, we're training the communication layers and specific inter-model adapters". Some claims in the memo have no source.
- **Paper, "A Jury, Not an Electorate" (arXiv 2610.21085, 15 October 2026).** Nine models of 3B parameters or less answer 1,560 mostly multiple-choice questions. Expectation maximisation learns the reliability of each model from patterns of agreement, with no labels, and a weighted vote combines the answers. The jury scored 76.9%. The best single model scored 75.0%, and a fusion with weights from labels scored 76.2%. The results rebuild in approximately 10 CPU-minutes.
- **Paper, "Screen Before You Add" (14 October 2026, on the lab's own site).** A short test shows whether a new model improves an ensemble. It saves 21–23% of the calls with the same decision, or approximately 37% with less than one point of loss. A strong model alone does not always make the group better, and every tested model made at least one task worse.
- **TSI simulations (GitHub).** This is theory with small toy tasks, described below.
- **vivarium.** A "family of topological models". It has a waitlist only, and the lab plans an open-source release.
- **manifold.** A weekly table that rates AI architectures, such as LLMs, spiking networks, world models and organoid computing. Each rating links to its evidence.
- **Hugging Face.** Six "abliterated" models with refusals removed, in a collection with the tagline "intelligence without permission".

### The TSI theory

TSI uses simplicial complexes and sheaves. Points are agents, links are channels between two agents, and filled triangles and larger filled shapes are joint channels for three or more agents. A sheaf gives each agent its local view of the task, with rules for when two local views agree. Cohomology then counts "holes": places where correct local views cannot join into one correct global answer. If a task has such a hole, pairwise messages cannot solve it. Only a joint channel across the hole solves it.

In the simulation with six agents in a ring, a joint channel for all six agents gave 100% exact answers. Pairwise messages gave 26.6%, and the ring alone gave 16.9%. These are toy tasks, not LLM tests. This research did not find the full TSI paper.

### How the lab may train its models

The lab has not published a training method. Its two papers keep all models frozen. Three known approaches fit the words of the memo. This section is an inference, not a published fact.

1. **Train only the topology.** The models talk in text, and a small network learns which links to use for each task. The reward is accuracy minus token cost. GPTSwarm, G-Designer and AgentPrune work this way.
2. **Train inter-model adapters.** A small trained layer translates the internal state of model A into a form that model B reads directly. The base models stay frozen. Cache-to-Cache (2025) and "Communicating Activations Between Language Model Agents" (ICML 2025) work this way. The memo's "inter-model adapters" fits this approach best.
3. **Train communication with reinforcement learning.** Agents learn what to send from the reward of the group. Optima (2024) trained agents to communicate with fewer tokens.

A vivarium model is probably a bundle: frozen open models, small adapter weights, a topology for each task type and a combination rule.

## Vectors need the runtime, text does not

Text needs only a communication layer. Model A writes text, and code gives the text to model B in its prompt. This works with every runtime, and it is the right method between devices over iroh, because text is small.

Vectors need the runtime. An adapter reads the internal numbers of a layer of model A and puts translated numbers into model B during its calculation. Only the inference engine has access there. An API gives only tokens in and tokens out.

From what is known of llama.cpp (the current code was not checked), the library has part of this, and its HTTP server has none of it:

| What the adapter needs                     | llama.cpp library                       | llama.cpp HTTP server |
| ------------------------------------------ | --------------------------------------- | --------------------- |
| Read internal numbers of model A           | Yes, through an evaluation callback     | No                    |
| Put vectors into the input of model B      | Yes, as input embeddings, as for images | No general way        |
| Put vectors into a middle layer of model B | Only fixed control vectors              | No                    |
| Put the KV cache of model A into model B   | No                                      | No                    |

hearthd runs llama.cpp as a separate server over HTTP. Thus vector communication needs one of these changes:

- **Level 1, input.** hearthd links llama.cpp as a library and runs both models in one process. Model A acts as an encoder, and the adapter acts as a projector, as image input works. This needs no fork. The confidential compute design needs the same library link.
- **Level 2, middle layers.** Extend the control-vector hook to new vectors for each token and each request. This needs a fork or an upstream change. Decision 4 of CLAUDE.md already allows a fork as a source of builds for a runtime.
- **Level 3, KV cache.** Merge the cache of model A into model B. This is hard, because each architecture has its own cache layout.

Limits: training happens in PyTorch, not in llama.cpp. Adapters must train on the internal numbers of the quantised models that Hearthscale runs. Each pair of models needs its own adapter, and a model update needs new adapters. Both models must fit in memory at the same time, and the second model waits for the first.

Recommended order: test in PyTorch whether two adapted small models beat one model of the same total size on Hearthscale tasks. Build level 1 only if the test shows a gain. Do levels 2 and 3 only if level 1 shows a clear gain.

## What Hearthscale takes for swarms

1. The planner selects the topology for the task, not only the number of agents.
2. A swarm mixes model families, because copies of one model make the same errors. Community devices hold many different models, so a swarm gets this diversity at no cost.
3. The duplicate-run check becomes a jury of 3–9 different small models, weighted by learned reliability. The same method can find devices that give bad results. It works best for short answers, such as a choice, a number or a label.
4. A new model joins a swarm pool only after a short screening test. The model hub can rank a model by what it adds to a group, not only by its score alone.
5. Some tasks need one channel for a group of agents, because pairwise messages cannot solve them. The shared board of a swarm is such a channel.

One decision stays open: whether the Hearthscale catalogue lists models with refusals removed.

## Sources

- [distributed.inc](https://distributed.inc/), [memo](https://distributed.inc/research/our-imperative-duty-to-exist/), [vivarium](https://distributed.inc/vivarium/), [manifold](https://distributed.inc/manifold/)
- [arXiv 2610.21085: A Jury, Not an Electorate](https://arxiv.org/abs/2610.21085)
- [Screen Before You Add](https://vault.dcog.com/papers/screen-before-you-add.pdf)
- [GitHub: distributedcognition](https://github.com/distributedcognition), [jury](https://github.com/distributedcognition/jury), [tsi-simulation](https://github.com/distributedcognition/tsi-simulation)
- [Hugging Face: distributedcognition](https://huggingface.co/distributedcognition)
- GPTSwarm, MacNet, G-Designer, AgentPrune, Cache-to-Cache, "Communicating Activations Between Language Model Agents" and Optima are cited from the 2024–2025 literature without links. The Google, DeepMind and MIT study is in [research/swarms/agent-swarms.md](research/swarms/agent-swarms.md).
