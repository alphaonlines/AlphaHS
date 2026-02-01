FROM postgres:16

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-venv python3-pip \
  && rm -rf /var/lib/apt/lists/*

# Create venv for patroni (PEP 668 safe)
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
RUN pip install --no-cache-dir patroni[etcd] psycopg2-binary

USER postgres

ENTRYPOINT ["/opt/venv/bin/patroni", "/config/patroni.yml"]
