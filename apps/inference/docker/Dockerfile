# syntax=docker/dockerfile:1
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates libgomp1 libvulkan1 mesa-vulkan-drivers tini \
 && rm -rf /var/lib/apt/lists/*

RUN userdel --remove ubuntu \
 && useradd --uid 1000 --user-group --create-home --home-dir /home/hearthscale hearthscale \
 && install -d -o hearthscale -g hearthscale /data

COPY hearthd catalog.json /opt/hearthscale/
COPY setup /opt/hearthscale/setup

# NVIDIA's toolkit mounts its Vulkan driver only with `graphics`.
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
