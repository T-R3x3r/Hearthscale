# syntax=docker/dockerfile:1
# The headless Server as a container image. The build context is the folder
# of the headless Server archive, `hearthd-linux-x64.tar.gz`: the daemon,
# the catalogue it reads beside itself and its setup page.
FROM ubuntu:24.04

# libgomp1 is the CPU builds' OpenMP; libvulkan1 and Mesa's drivers run the
# Vulkan builds on AMD and Intel graphics, and NVIDIA's container toolkit
# mounts NVIDIA's own driver; tini reaps the processes the runtimes start.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates libgomp1 libvulkan1 mesa-vulkan-drivers tini \
 && rm -rf /var/lib/apt/lists/*

# One user, uid 1000, in place of the base image's own `ubuntu` user.
RUN userdel --remove ubuntu \
 && useradd --uid 1000 --user-group --create-home --home-dir /home/hearthscale hearthscale \
 && install -d -o hearthscale -g hearthscale /data

COPY hearthd catalog.json /opt/hearthscale/
COPY setup /opt/hearthscale/setup

# The daemon keeps its models, runtimes and keys under /data/hearthscale.
# NVIDIA's toolkit mounts the Vulkan driver only with the graphics
# capability, and the device list only with utility.
ENV PATH=/opt/hearthscale:$PATH \
    XDG_DATA_HOME=/data \
    NO_COLOR=1 \
    HEARTHSCALE_CONTAINER=1 \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics

USER hearthscale
WORKDIR /home/hearthscale
VOLUME /data
EXPOSE 7285
ENTRYPOINT ["/usr/bin/tini", "--", "hearthd"]
CMD ["run", "--setup", "0.0.0.0:7285"]
